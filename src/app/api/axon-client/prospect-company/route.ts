import { NextResponse } from "next/server";
import { criarClienteServidor } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type JsonRecord = Record<string, any>;
type RegistryContact = {
  name: string;
  qualification: string | null;
  memberType: string | null;
  entryDate: string | null;
};

const CNAE_BY_TERM: Array<{ match: string[]; codes: string[] }> = [
  { match: ["restaurant", "fast_food", "hamburg", "lanche", "restaurante", "bar", "lanchonete"], codes: ["5611201", "5611202", "5611203"] },
  { match: ["cafe", "cafeteria", "coffee"], codes: ["5611203", "5611201"] },
  { match: ["clinic", "clinica", "healthcare"], codes: ["8630501", "8630502", "8630503", "8630504", "8630599"] },
  { match: ["dentista", "dentistry", "odont"], codes: ["8630504"] },
  { match: ["fitness_centre", "academia", "gym"], codes: ["9313100"] },
  { match: ["bakery", "padaria"], codes: ["1091101", "1091102", "4721102"] },
  { match: ["hairdresser", "beauty", "salao", "salon"], codes: ["9602501", "9602502"] }
];

function normalizeText(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function normalizeCnpj(value: unknown): string {
  return String(value ?? "").replace(/[^a-z0-9]/gi, "").toUpperCase();
}

function calculateCnpjDigit(value: string, weights: number[]): number {
  const sum = value.split("").reduce((total, char, index) => {
    return total + (char.charCodeAt(0) - 48) * weights[index];
  }, 0);
  const remainder = sum % 11;
  return remainder < 2 ? 0 : 11 - remainder;
}

function isValidCnpj(value: string): boolean {
  if (!/^[A-Z0-9]{12}[0-9]{2}$/.test(value)) return false;
  if (/^(.)\1{13}$/.test(value)) return false;
  const first = calculateCnpjDigit(value.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const second = calculateCnpjDigit(value.slice(0, 12) + String(first), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return value.endsWith(String(first) + String(second));
}

function clean(value: unknown, max = 240): string | null {
  const text = String(value ?? "").trim();
  return text ? text.slice(0, max) : null;
}

async function fetchJson(url: string, timeoutMs = 16000, revalidateSeconds = 21600): Promise<{ response: Response; data: JsonRecord }> {
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "AxonCentralComercial/1.0 (https://axon-clientes.vercel.app)" },
    next: { revalidate: revalidateSeconds },
    signal: AbortSignal.timeout(timeoutMs)
  });
  const text = await response.text();
  let data: JsonRecord;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("A fonte cadastral retornou um formato inesperado. Nenhum dado foi importado.");
  }
  return { response, data };
}

function phoneFrom(parts: unknown[]): string | null {
  const value = parts.map(part => String(part ?? "").trim()).filter(Boolean).join("");
  return value || null;
}

function buildAddress(establishment: JsonRecord): string | null {
  const city = establishment.cidade?.nome || establishment.municipio || "";
  const state = establishment.estado?.sigla || establishment.uf || "";
  return [
    establishment.tipo_logradouro,
    establishment.logradouro,
    establishment.numero,
    establishment.complemento,
    establishment.bairro,
    establishment.cep ? "CEP " + establishment.cep : "",
    city,
    state
  ].map(value => String(value ?? "").trim()).filter(Boolean).join(", ") || null;
}

function mapOpenCnpj(raw: JsonRecord, queriedCnpj: string) {
  const establishment = raw.estabelecimento || {};
  const activity = establishment.atividade_principal || {};
  const partners = Array.isArray(raw.socios) ? raw.socios : [];
  const contacts: RegistryContact[] = [];
  for (const partner of partners as JsonRecord[]) {
    const name = clean(partner.nome, 180);
    if (!name) continue;
    contacts.push({
      name,
      qualification: clean(partner.qualificacao_socio?.descricao || partner.qualificacao_socio, 180),
      memberType: clean(partner.tipo, 80),
      entryDate: clean(partner.data_entrada, 10)
    });
  }
  return {
    cnpj: normalizeCnpj(establishment.cnpj || raw.cnpj || queriedCnpj),
    legalName: clean(raw.razao_social, 240),
    tradeName: clean(establishment.nome_fantasia, 240),
    status: clean(establishment.situacao_cadastral, 80),
    legalNature: clean(raw.natureza_juridica?.descricao, 180),
    companySize: clean(raw.porte?.descricao, 80),
    openedAt: clean(establishment.data_inicio_atividade, 10),
    capitalSocial: clean(raw.capital_social, 40),
    mainCnaeCode: clean(activity.id, 30),
    mainCnaeDescription: clean(activity.descricao, 240),
    phone: phoneFrom([establishment.ddd1, establishment.telefone1]) || phoneFrom([establishment.ddd2, establishment.telefone2]),
    email: clean(establishment.email, 180),
    address: buildAddress(establishment),
    source: "openCNPJ",
    sourceUrl: "https://opencnpj.com.br/documentacao/",
    checkedAt: new Date().toISOString(),
    contacts
  };
}

function mapMinhaReceita(raw: JsonRecord, queriedCnpj: string) {
  const contacts: RegistryContact[] = [];
  for (const partner of (Array.isArray(raw.qsa) ? raw.qsa : []) as JsonRecord[]) {
    const name = clean(partner.nome_socio, 180);
    if (!name) continue;
    contacts.push({
      name,
      qualification: clean(partner.qualificacao_socio, 180),
      memberType: partner.identificador_de_socio === 1
        ? "Pessoa jurídica"
        : partner.identificador_de_socio === 2
          ? "Pessoa física"
          : partner.identificador_de_socio === 3
            ? "Estrangeiro"
            : null,
      entryDate: clean(partner.data_entrada_sociedade, 10)
    });
  }
  return {
    cnpj: normalizeCnpj(raw.cnpj || queriedCnpj),
    legalName: clean(raw.razao_social, 240),
    tradeName: clean(raw.nome_fantasia, 240),
    status: clean(raw.descricao_situacao_cadastral, 80),
    legalNature: clean(raw.natureza_juridica, 180),
    companySize: clean(raw.porte, 80),
    openedAt: clean(raw.data_inicio_atividade, 10),
    capitalSocial: clean(raw.capital_social, 40),
    mainCnaeCode: clean(raw.cnae_fiscal, 30),
    mainCnaeDescription: clean(raw.cnae_fiscal_descricao, 240),
    phone: phoneFrom([raw.ddd_telefone_1, raw.ddd_telefone_2]),
    email: clean(raw.email, 180),
    address: buildAddress({
      tipo_logradouro: raw.descricao_tipo_de_logradouro,
      logradouro: raw.logradouro,
      numero: raw.numero,
      complemento: raw.complemento,
      bairro: raw.bairro,
      cep: raw.cep,
      municipio: raw.municipio,
      uf: raw.uf
    }),
    source: "Minha Receita",
    sourceUrl: "https://docs.minhareceita.org/como-usar/",
    checkedAt: new Date().toISOString(),
    contacts
  };
}

async function lookupCnpj(cnpj: string) {
  let openError: unknown = null;
  try {
    const { response, data } = await fetchJson("https://api.opencnpj.com.br/cnpj/" + encodeURIComponent(cnpj), 16000, 21600);
    if (response.ok && data && data.estabelecimento) {
      return mapOpenCnpj(data, cnpj);
    }
    if (response.status !== 404) {
      openError = new Error(response.status === 429
        ? "A consulta cadastral atingiu o limite temporário. Tente novamente mais tarde."
        : "A fonte OpenCNPJ não conseguiu concluir a consulta.");
    }
  } catch (error) {
    openError = error;
  }

  // O espelho Minha Receita atende CNPJs numéricos. O OpenCNPJ acima cobre também o formato alfanumérico.
  if (/^\d{14}$/.test(cnpj)) {
    try {
      const { response, data } = await fetchJson("https://minhareceita.org/" + encodeURIComponent(cnpj), 16000, 21600);
      if (response.ok && data && data.cnpj) return mapMinhaReceita(data, cnpj);
      if (response.status === 404) throw new Error("CNPJ não encontrado na base cadastral consultada.");
      if (response.status === 429) throw new Error("A fonte cadastral está limitando as consultas neste momento. Aguarde um pouco e tente novamente.");
    } catch (error) {
      if (error instanceof Error && error.message.includes("CNPJ não encontrado")) throw error;
      if (!openError) openError = error;
    }
  }

  if (openError instanceof Error && openError.message.includes("limite temporário")) throw openError;
  throw new Error("Não foi possível consultar esse CNPJ nas fontes abertas agora. Confira o número ou tente novamente mais tarde.");
}

function candidateFrom(raw: JsonRecord) {
  const establishment = raw.estabelecimento || {};
  const cnpj = normalizeCnpj(raw.cnpj || establishment.cnpj || "");
  if (!/^[A-Z0-9]{12}[0-9]{2}$/.test(cnpj)) return null;
  const cnae = establishment.atividade_principal || {};
  return {
    cnpj,
    legalName: clean(raw.razao_social, 240),
    tradeName: clean(establishment.nome_fantasia || raw.nome_fantasia, 240),
    status: clean(establishment.situacao_cadastral || raw.descricao_situacao_cadastral, 80),
    city: clean(establishment.cidade?.nome || establishment.municipio || raw.municipio, 120),
    state: clean(establishment.estado?.sigla || establishment.uf || raw.uf, 2),
    address: buildAddress(establishment.logradouro ? establishment : {
      tipo_logradouro: raw.descricao_tipo_de_logradouro,
      logradouro: raw.logradouro,
      numero: raw.numero,
      complemento: raw.complemento,
      bairro: raw.bairro,
      cep: raw.cep,
      municipio: raw.municipio,
      uf: raw.uf
    }),
    mainCnaeCode: clean(cnae.id || raw.cnae_fiscal, 30),
    mainCnaeDescription: clean(cnae.descricao || raw.cnae_fiscal_descricao, 240)
  };
}

function companyNameScore(target: string, candidate: { legalName: string | null; tradeName: string | null }): number {
  const stopWords = new Set(["ltda", "limitada", "eireli", "me", "epp", "sa", "s", "a", "empresarial", "empresa"]);
  const tokens = (value: string) => normalizeText(value).split(" ").filter(token => token.length > 1 && !stopWords.has(token));
  const wanted = tokens(target);
  if (!wanted.length) return 0;
  const scores = [candidate.tradeName, candidate.legalName].filter(Boolean).map(name => {
    const normalized = normalizeText(name);
    const wantedNormalized = normalizeText(target);
    if (normalized === wantedNormalized) return 1;
    if (normalized.includes(wantedNormalized) || wantedNormalized.includes(normalized)) return 0.88;
    const actual = tokens(name || "");
    if (!actual.length) return 0;
    const intersection = wanted.filter(token => actual.includes(token)).length;
    return intersection / Math.max(wanted.length, actual.length);
  });
  return scores.length ? Math.max(...scores) : 0;
}

async function findCompanyCandidates(companyName: string, city: string, state: string, segment: string) {
  const normalizedSegment = normalizeText(segment).replace(/ /g, "_") + " " + normalizeText(companyName);
  const rule = CNAE_BY_TERM.find(item =>
    item.match.some(token => normalizedSegment.includes(normalizeText(token).replace(/ /g, "_")))
  );
  if (!rule) {
    return {
      candidates: [],
      message: "Ainda não existe um filtro CNAE confiável para esse segmento. Digite o CNPJ manualmente para consultar o cadastro e os sócios."
    };
  }

  const municipalityUrl = "https://servicodados.ibge.gov.br/api/v1/localidades/estados/" + encodeURIComponent(state) + "/municipios?orderBy=nome";
  const municipalityResponse = await fetch(municipalityUrl, {
    headers: { Accept: "application/json" },
    next: { revalidate: 86400 },
    signal: AbortSignal.timeout(12000)
  });
  if (!municipalityResponse.ok) {
    throw new Error("Não foi possível identificar o código oficial do município. Use a consulta manual pelo CNPJ.");
  }
  const municipalities = await municipalityResponse.json();
  const municipality = Array.isArray(municipalities)
    ? municipalities.find((item: JsonRecord) => normalizeText(item.nome) === normalizeText(city))
    : null;
  if (!municipality?.id) {
    throw new Error("Não encontrei esse município na base do IBGE. Confira a cidade ou use a consulta manual pelo CNPJ.");
  }

  const url = new URL("https://minhareceita.org/");
  url.searchParams.set("uf", state);
  url.searchParams.set("municipio", String(municipality.id));
  url.searchParams.set("cnae", rule.codes.join(","));
  url.searchParams.set("limit", "1024");

  const { response, data } = await fetchJson(url.toString(), 20000, 21600);
  if (!response.ok) {
    if (response.status === 429) {
      throw new Error("A busca cadastral por município está temporariamente limitada pela fonte gratuita. Digite o CNPJ manualmente ou tente novamente mais tarde.");
    }
    throw new Error("A fonte cadastral não conseguiu listar empresas desse segmento agora. Use a consulta manual pelo CNPJ.");
  }

  const rows = Array.isArray(data) ? data : Array.isArray(data.data) ? data.data : [];
  const candidates = rows
    .map((row: JsonRecord) => candidateFrom(row))
    .filter(Boolean)
    .map((candidate: any) => ({
      ...candidate,
      score: Math.round(companyNameScore(companyName, candidate) * 100)
    }))
    .filter((candidate: any) => candidate.score >= 20)
    .sort((a: any, b: any) => b.score - a.score)
    .slice(0, 6);

  return {
    candidates,
    message: candidates.length
      ? "Encontramos possíveis correspondências cadastrais. Confira nome, cidade e situação antes de abrir o QSA."
      : "Não encontramos uma correspondência segura pelo nome. Você pode consultar manualmente informando o CNPJ."
  };
}

export async function POST(request: Request) {
  try {
    const supabase = await criarClienteServidor();
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) {
      return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });
    }

    const body = await request.json();
    const agencyId = String(body.agencyId || "").trim();
    const action = String(body.action || "").trim();
    if (!agencyId) return NextResponse.json({ error: "Agência não informada." }, { status: 400 });

    const { data: membership, error: memberError } = await supabase
      .from("axon_client_agency_members")
      .select("role")
      .eq("agency_id", agencyId)
      .eq("user_id", auth.user.id)
      .maybeSingle();

    if (memberError || membership?.role !== "owner") {
      return NextResponse.json({ error: "A consulta cadastral está disponível somente para a conta proprietária da Axon." }, { status: 403 });
    }

    if (action === "lookup") {
      const cnpj = normalizeCnpj(body.cnpj);
      if (!isValidCnpj(cnpj)) {
        return NextResponse.json({ error: "Informe um CNPJ válido, com 14 caracteres e dígitos verificadores corretos." }, { status: 400 });
      }
      const registry = await lookupCnpj(cnpj);
      return NextResponse.json({ registry });
    }

    if (action === "match") {
      const companyName = clean(body.companyName, 180);
      const city = clean(body.city, 100);
      const state = String(body.state || "").trim().toUpperCase();
      const segment = clean(body.segment, 120) || "";
      if (!companyName || !city || !/^[A-Z]{2}$/.test(state)) {
        return NextResponse.json({ error: "Informe empresa, cidade e estado para procurar possíveis CNPJs." }, { status: 400 });
      }
      const result = await findCompanyCandidates(companyName, city, state, segment);
      return NextResponse.json(result);
    }

    return NextResponse.json({ error: "Tipo de consulta não reconhecido." }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível concluir a consulta cadastral.";
    const status = message.includes("CNPJ válido") ? 400 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}

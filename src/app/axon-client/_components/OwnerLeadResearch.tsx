"use client";

import { useMemo, useState } from "react";
import { criarCliente } from "@/lib/supabase/client";

type Prospect = {
  osm_id: string;
  osm_type: string;
  name: string;
  category: string;
  address: string | null;
  city: string;
  state: string;
  phone: string | null;
  website: string | null;
  instagram: string | null;
  latitude: number | null;
  longitude: number | null;
  maps_url: string;
};

type RegistryContact = {
  name: string;
  qualification: string | null;
  memberType: string | null;
  entryDate: string | null;
};

type CompanyRegistry = {
  cnpj: string;
  legalName: string | null;
  tradeName: string | null;
  status: string | null;
  legalNature: string | null;
  companySize: string | null;
  openedAt: string | null;
  capitalSocial: string | null;
  mainCnaeCode: string | null;
  mainCnaeDescription: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  source: string;
  sourceUrl: string;
  checkedAt: string;
  contacts: RegistryContact[];
};

type CompanyCandidate = {
  cnpj: string;
  legalName: string | null;
  tradeName: string | null;
  status: string | null;
  city: string | null;
  state: string | null;
  address: string | null;
  mainCnaeCode: string | null;
  mainCnaeDescription: string | null;
  score: number;
};

type ResearchState = {
  loadingMatches?: boolean;
  loadingLookup?: boolean;
  candidates?: CompanyCandidate[];
  registry?: CompanyRegistry;
  message?: string;
  error?: string;
  primaryName?: string;
};

function formatCnpj(value: string) {
  const digits = value.replace(/[^a-z0-9]/gi, "").toUpperCase();
  if (digits.length !== 14) return value;
  return digits.length === 14
    ? digits.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, "$1.$2.$3/$4-$5")
    : value;
}

function formatMoney(value: string | null) {
  if (!value) return "—";
  const number = Number(value);
  return Number.isFinite(number)
    ? number.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 2 })
    : value;
}

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value + (value.length === 10 ? "T12:00:00" : ""));
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("pt-BR");
}

export default function OwnerLeadResearch({ agencyId, userId, onImported }: { agencyId: string; userId: string; onImported: () => Promise<void> }) {
  const supabase = useMemo(() => criarCliente(), []);
  const [term, setTerm] = useState("hamburguerias");
  const [city, setCity] = useState("Jaú");
  const [state, setState] = useState("SP");
  const [limit, setLimit] = useState("30");
  const [results, setResults] = useState<Prospect[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [research, setResearch] = useState<Record<string, ResearchState>>({});
  const [cnpjInputs, setCnpjInputs] = useState<Record<string, string>>({});
  const [searching, setSearching] = useState(false);
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(false);

  function keyOf(item: Prospect) {
    return item.osm_type + ":" + item.osm_id;
  }

  function patchResearch(key: string, patch: Partial<ResearchState>) {
    setResearch(current => ({
      ...current,
      [key]: { ...(current[key] || {}), ...patch }
    }));
  }

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setSearching(true);
    setError("");
    setMessage("");
    setResults([]);
    setSelected([]);
    setResearch({});
    setCnpjInputs({});
    setSearched(false);

    try {
      const cacheKey = "axon-prospect-v1:" + [term, city, state, limit]
        .map(value => String(value).trim().toLocaleLowerCase("pt-BR")).join("|");
      let cached: { savedAt: number; results: Prospect[] } | null = null;

      try {
        const raw = window.localStorage.getItem(cacheKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Date.now() - parsed.savedAt < 6 * 60 * 60 * 1000 && Array.isArray(parsed.results)) cached = parsed;
          else window.localStorage.removeItem(cacheKey);
        }
      } catch {
        // Cache local é opcional.
      }

      let found: Prospect[];
      if (cached) {
        found = cached.results;
        setMessage("Resultados recuperados do cache local, válidos por até 6 horas.");
      } else {
        const response = await fetch("/api/axon-client/prospect-search", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Accept": "application/json" },
          body: JSON.stringify({ term, city, state, limit: Number(limit), agencyId })
        });
        const responseText = await response.text();
        let data: { error?: string; results?: Prospect[] };
        try {
          data = JSON.parse(responseText);
        } catch {
          if (responseText.trimStart().startsWith("<")) {
            throw new Error("O servidor retornou uma página HTML em vez dos dados da pesquisa. Atualize a página e tente novamente.");
          }
          throw new Error("O servidor retornou uma resposta inválida. Tente novamente em instantes.");
        }
        if (!response.ok) throw new Error(data.error || "Não foi possível pesquisar agora.");
        found = data.results || [];
        try {
          window.localStorage.setItem(cacheKey, JSON.stringify({ savedAt: Date.now(), results: found }));
        } catch {
          // Cache local é opcional.
        }
      }

      setResults(found);
      setSelected(found.map(keyOf));
      setSearched(true);

      const { error: historyError } = await supabase.from("axon_internal_prospect_searches").insert({
        agency_id: agencyId,
        query: term + " em " + city,
        city,
        state,
        segment: term,
        provider: "openstreetmap",
        result_count: found.length,
        searched_by: userId
      });
      if (historyError) console.warn("Não foi possível salvar o histórico da pesquisa:", historyError.message);

      if (!found.length) setMessage("Nenhuma empresa encontrada nessa região. Tente outro termo ou cidade.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na pesquisa.");
    } finally {
      setSearching(false);
    }
  }

  async function findCnpjCandidates(item: Prospect) {
    const key = keyOf(item);
    patchResearch(key, { loadingMatches: true, error: "", message: "", candidates: [], registry: undefined });
    try {
      const response = await fetch("/api/axon-client/prospect-company", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({
          action: "match",
          agencyId,
          companyName: item.name,
          city: item.city,
          state: item.state,
          segment: item.category || term
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Não foi possível localizar o CNPJ.");
      patchResearch(key, {
        candidates: Array.isArray(data.candidates) ? data.candidates : [],
        message: data.message || "Confira as possíveis correspondências antes de selecionar."
      });
    } catch (err) {
      patchResearch(key, { error: err instanceof Error ? err.message : "Falha ao procurar o CNPJ." });
    } finally {
      patchResearch(key, { loadingMatches: false });
    }
  }

  async function lookupCnpj(item: Prospect, value: string) {
    const key = keyOf(item);
    patchResearch(key, { loadingLookup: true, error: "", message: "", registry: undefined });
    try {
      const response = await fetch("/api/axon-client/prospect-company", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ action: "lookup", agencyId, cnpj: value })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Não foi possível consultar esse CNPJ.");
      const registry = data.registry as CompanyRegistry;
      patchResearch(key, {
        registry,
        candidates: [],
        primaryName: "",
        message: "Cadastro consultado. Revise os dados e selecione o contato principal antes de importar."
      });
    } catch (err) {
      patchResearch(key, { error: err instanceof Error ? err.message : "Falha na consulta do CNPJ." });
    } finally {
      patchResearch(key, { loadingLookup: false });
    }
  }

  async function importSelected() {
    const chosen = results.filter(item => selected.includes(keyOf(item)));
    if (!chosen.length) return;

    setImporting(true);
    setError("");
    setMessage("");

    try {
      const { data: existing, error: checkError } = await supabase
        .from("axon_internal_prospect_leads")
        .select("source_place_id,phone,company_name,cnpj")
        .eq("agency_id", agencyId)
        .limit(2000);
      if (checkError) throw checkError;

      const existingIds = new Set((existing || [])
        .map((row: { source_place_id: string | null }) => row.source_place_id)
        .filter(Boolean));
      const existingPhones = new Set((existing || [])
        .map((row: { phone: string | null }) => (row.phone || "").replace(/\D/g, ""))
        .filter((phone: string) => phone.length >= 8));
      const existingNames = new Set((existing || [])
        .map((row: { company_name: string }) => row.company_name.trim().toLocaleLowerCase("pt-BR")));
      const existingCnpjs = new Set((existing || [])
        .map((row: { cnpj: string | null }) => (row.cnpj || "").replace(/[^a-z0-9]/gi, "").toUpperCase())
        .filter(Boolean));

      const fresh = chosen.filter(item => {
        const key = keyOf(item);
        const registry = research[key]?.registry;
        const phone = (item.phone || "").replace(/\D/g, "");
        const cnpj = registry?.cnpj || "";
        return !existingIds.has(key)
          && !(phone.length >= 8 && existingPhones.has(phone))
          && !existingNames.has(item.name.trim().toLocaleLowerCase("pt-BR"))
          && !(cnpj && existingCnpjs.has(cnpj));
      });

      if (!fresh.length) {
        setMessage("Os leads selecionados já estão cadastrados. Nenhum duplicado foi criado.");
        return;
      }

      const payload = fresh.map(item => {
        const key = keyOf(item);
        const stateForItem = research[key];
        const registry = stateForItem?.registry || null;
        const primaryName = stateForItem?.primaryName || "";
        const primaryContact = registry?.contacts.find(contact => contact.name === primaryName) || null;
        const sourceName = registry?.source === "Minha Receita" ? "minha_receita" : "open_cnpj";
        const qsaContacts = (registry?.contacts || []).map(contact => ({
          full_name: contact.name,
          qualification: contact.qualification,
          member_type: contact.memberType,
          entry_date: contact.entryDate,
          is_primary: !!primaryContact && contact.name === primaryContact.name,
          source: sourceName
        }));

        return {
          company_name: item.name,
          contact_name: primaryContact?.name || null,
          phone: item.phone || registry?.phone || null,
          whatsapp: item.phone || null,
          email: registry?.email || null,
          website: item.website,
          instagram: item.instagram,
          city: item.city || city,
          state: item.state || state,
          segment: item.category || term,
          source_place_id: key,
          google_maps_url: item.maps_url,
          notes: registry
            ? "Prospect encontrado no OpenStreetMap. CNPJ e QSA consultados em " + registry.source + " em " + new Date(registry.checkedAt).toLocaleString("pt-BR") + "."
            : "Encontrado pela pesquisa de prospecção da Axon. Fonte: OpenStreetMap.",
          cnpj: registry?.cnpj || null,
          legal_name: registry?.legalName || null,
          registration_status: registry?.status || null,
          legal_nature: registry?.legalNature || null,
          company_size: registry?.companySize || null,
          main_cnae: registry?.mainCnaeCode || null,
          main_cnae_description: registry?.mainCnaeDescription || null,
          capital_social: registry?.capitalSocial || null,
          opened_at: registry?.openedAt || null,
          registry_source: registry?.source || null,
          registry_checked_at: registry?.checkedAt || null,
          contacts: qsaContacts
        };
      });

      const { data: result, error: insertError } = await supabase.rpc("axon_internal_prospect_import_companies", {
        p_agency_id: agencyId,
        p_companies: payload
      });
      if (insertError) throw insertError;

      const summary = (result || {}) as { inserted_count?: number; ignored_count?: number };
      setMessage(
        (summary.inserted_count || 0) + " empresa(s) importada(s) para Novo lead. "
        + (summary.ignored_count || 0) + " duplicado(s) ignorado(s). "
        + "Os sócios foram vinculados às respectivas empresas."
      );
      await onImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível importar os leads.");
    } finally {
      setImporting(false);
    }
  }

  const allSelected = results.length > 0 && selected.length === results.length;

  return <section className="or-wrap">
    <style jsx>{`
      .or-wrap{border:1px solid #3B2D22;border-radius:15px;background:linear-gradient(145deg,#1B1511,#120E0B);padding:18px;color:#FBF6EF}
      .or-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;margin-bottom:16px}.or-kicker{font-size:9px;letter-spacing:1.5px;color:#FF9A4E;font-weight:850}.or-head h3{font-size:20px;margin:5px 0}.or-head p{color:#A79A8E;font-size:11px;margin:0;line-height:1.5}
      .or-provider{font-size:9px;border:1px solid #47634A;color:#A6D7A9;border-radius:30px;padding:6px 9px;white-space:nowrap}
      .or-form{display:grid;grid-template-columns:1.4fr 1fr .55fr .45fr auto;gap:9px;align-items:end}.or-field{display:grid;gap:5px}.or-field label{font-size:9px;color:#B9AA9B;font-weight:700}.or-field input,.or-field select{width:100%;height:40px;border:1px solid #49382B;border-radius:8px;background:#100C09;color:#FBF6EF;padding:0 10px;font-size:11px;min-width:0}.or-button{height:40px;border:1px solid #FF9A4E;border-radius:9px;background:#FF7A18;color:#1B1008;padding:0 14px;font-size:11px;font-weight:800;cursor:pointer}.or-button:disabled{opacity:.5;cursor:wait}
      .or-info{font-size:10px;color:#A79A8E;line-height:1.5;margin:12px 0 0}.or-alert{margin-top:12px;padding:10px;border-radius:8px;font-size:11px}.or-alert.error{border:1px solid #E04A3F55;color:#FFB2AB;background:#E04A3F14}.or-alert.success{border:1px solid #16D2A644;color:#9BE8D2;background:#16D2A612}
      .or-results{margin-top:18px}.or-results-head{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px}.or-results-head strong{font-size:12px}.or-results-head span{font-size:10px;color:#A79A8E}.or-list{display:grid;gap:8px}.or-item{display:flex;align-items:flex-start;gap:10px;padding:12px;border:1px solid #3A2D24;border-radius:10px;background:#17110E}.or-item>input{margin-top:3px;accent-color:#FF7A18}.or-copy{flex:1;min-width:0}.or-copy b{display:block;font-size:11px;line-height:1.4}.or-copy small{display:block;color:#A79A8E;font-size:9px;margin-top:4px;line-height:1.5;overflow-wrap:anywhere}.or-meta{display:flex;gap:10px;flex-wrap:wrap;margin-top:6px}.or-meta a{color:#FFB16F;font-size:9px;text-decoration:none}
      .or-enrich{margin-top:10px;border:1px solid #49382B;border-radius:9px;background:#120D0A;padding:10px}.or-enrich summary{font-size:10px;font-weight:800;color:#FFC18B;cursor:pointer}.or-enrich-body{display:grid;gap:9px;margin-top:10px}.or-row{display:flex;gap:7px;align-items:center;flex-wrap:wrap}.or-row input{height:36px;min-width:150px;flex:1;border:1px solid #49382B;border-radius:8px;background:#0D0907;color:#FBF6EF;padding:0 9px;font-size:10px}.or-subbutton{min-height:34px;border:1px solid #61452F;border-radius:8px;background:#261910;color:#FFD0A2;padding:0 10px;font-size:10px;font-weight:750;cursor:pointer}.or-subbutton:disabled{opacity:.5;cursor:wait}.or-candidates{display:grid;gap:6px}.or-candidate{display:flex;justify-content:space-between;align-items:center;gap:9px;padding:9px;border:1px solid #3B2D22;border-radius:8px;background:#19120E}.or-candidate-copy{min-width:0}.or-candidate-copy b{display:block;font-size:10px}.or-candidate-copy small{display:block;color:#A79A8E;font-size:9px;margin-top:3px;line-height:1.4}.or-registry{display:grid;gap:8px;padding:10px;border:1px solid #47634A66;border-radius:9px;background:#12201655}.or-registry-head{display:flex;gap:8px;align-items:flex-start;justify-content:space-between}.or-registry-head b{font-size:11px}.or-registry-grid{display:grid;grid-template-columns:1fr 1fr;gap:7px}.or-registry-cell{min-width:0;padding:7px;border:1px solid #FFFFFF0D;border-radius:7px;background:#070C0877}.or-registry-cell small{display:block;color:#91A996;font-size:8px}.or-registry-cell span{display:block;margin-top:3px;color:#E4EEE5;font-size:9px;overflow-wrap:anywhere}.or-partners{display:grid;gap:6px;margin-top:2px}.or-partner{display:flex;gap:8px;align-items:flex-start;padding:8px;border:1px solid #FFFFFF13;border-radius:7px;background:#09130D88}.or-partner input{margin-top:3px;accent-color:#FF9A4E}.or-partner span{min-width:0}.or-partner b{display:block;font-size:10px}.or-partner small{display:block;margin-top:3px;color:#A8B9AA;font-size:9px}.or-message{font-size:9px;color:#A79A8E;line-height:1.5}.or-alert-inline{color:#FFB2AB;font-size:10px;line-height:1.4}
      .or-empty{padding:24px;border:1px dashed #49382B;border-radius:10px;text-align:center;color:#A79A8E;font-size:11px;line-height:1.6}
      .or-actions{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:12px}.or-link{border:0;background:none;color:#FFB16F;font-size:10px;cursor:pointer;padding:5px}
      @media(max-width:850px){.or-form{grid-template-columns:1fr 1fr}.or-form .or-button{width:100%}}@media(max-width:520px){.or-wrap{padding:13px}.or-head{flex-direction:column}.or-form{grid-template-columns:1fr 1fr}.or-form .or-field:first-child{grid-column:1/-1}.or-form .or-button{grid-column:1/-1}.or-item{padding:10px}.or-candidate{align-items:flex-start;flex-direction:column}.or-registry-grid{grid-template-columns:1fr 1fr}}
    `}</style>

    <div className="or-head">
      <div>
        <span className="or-kicker">AXON · PROSPECÇÃO INTELIGENTE</span>
        <h3>Buscar novos leads</h3>
        <p>Encontre empresas por segmento e cidade, confira o CNPJ e o quadro societário e importe somente o que fizer sentido.</p>
      </div>
      <span className="or-provider">Bases abertas · sem chave paga</span>
    </div>

    <form className="or-form" onSubmit={search}>
      <div className="or-field"><label>O que deseja encontrar?</label><input value={term} onChange={e => setTerm(e.target.value)} required placeholder="Ex.: hamburguerias" /></div>
      <div className="or-field"><label>Cidade</label><input value={city} onChange={e => setCity(e.target.value)} required placeholder="Ex.: Jaú" /></div>
      <div className="or-field"><label>Estado</label><input value={state} onChange={e => setState(e.target.value.toUpperCase())} maxLength={2} required /></div>
      <div className="or-field"><label>Limite</label><select value={limit} onChange={e => setLimit(e.target.value)}><option value="10">10</option><option value="20">20</option><option value="30">30</option><option value="50">50</option></select></div>
      <button className="or-button" type="submit" disabled={searching}>{searching ? "Pesquisando…" : "Pesquisar empresas"}</button>
    </form>

    <p className="or-info">A lista inicial vem do OpenStreetMap. A identificação de CNPJ usa filtros públicos por município e CNAE; cada correspondência precisa ser confirmada. O QSA é consultado somente depois da escolha do CNPJ. As bases gratuitas podem ter defasagem ou indisponibilidade.</p>
    {error && <div className="or-alert error">{error}</div>}
    {message && <div className="or-alert success">{message}</div>}

    {searched && <div className="or-results">
      <div className="or-results-head">
        <div><strong>{results.length} resultado(s) encontrado(s)</strong><span> · Marque os estabelecimentos que deseja cadastrar</span></div>
        <button className="or-link" type="button" onClick={() => setSelected(allSelected ? [] : results.map(keyOf))}>{allSelected ? "Desmarcar todos" : "Selecionar todos"}</button>
      </div>

      {results.length === 0
        ? <div className="or-empty">Nenhuma empresa encontrada. Experimente outro termo ou município.</div>
        : <div className="or-list">
          {results.map(item => {
            const key = keyOf(item);
            const stateForItem = research[key] || {};
            const registry = stateForItem.registry;
            return <article className="or-item" key={key}>
              <input
                aria-label={"Selecionar " + item.name}
                type="checkbox"
                checked={selected.includes(key)}
                onChange={e => setSelected(current => e.target.checked ? [...current, key] : current.filter(id => id !== key))}
              />
              <div className="or-copy">
                <b>{item.name}</b>
                <small>{item.category} · {item.address || item.city + " – " + item.state}</small>
                <small>{[item.phone, item.website, item.instagram].filter(Boolean).join(" · ") || "Sem telefone ou site informado na fonte inicial"}</small>
                <span className="or-meta">
                  {item.website && <a href={item.website} target="_blank" rel="noreferrer">Site</a>}
                  {item.maps_url && <a href={item.maps_url} target="_blank" rel="noreferrer">Ver no mapa</a>}
                </span>

                <details className="or-enrich">
                  <summary>{registry ? "CNPJ e quadro societário consultados" : "Identificar CNPJ e sócios"}</summary>
                  <div className="or-enrich-body">
                    <div className="or-row">
                      <button className="or-subbutton" type="button" disabled={!!stateForItem.loadingMatches} onClick={() => void findCnpjCandidates(item)}>
                        {stateForItem.loadingMatches ? "Procurando CNPJs…" : "Sugerir CNPJ pelo nome e cidade"}
                      </button>
                    </div>
                    <div className="or-row">
                      <input
                        value={cnpjInputs[key] || ""}
                        onChange={e => setCnpjInputs(current => ({ ...current, [key]: e.target.value.toUpperCase() }))}
                        maxLength={18}
                        placeholder="Ou informe o CNPJ manualmente"
                        aria-label={"CNPJ de " + item.name}
                      />
                      <button className="or-subbutton" type="button" disabled={!!stateForItem.loadingLookup || !(cnpjInputs[key] || "").trim()} onClick={() => void lookupCnpj(item, cnpjInputs[key])}>
                        {stateForItem.loadingLookup ? "Consultando…" : "Consultar CNPJ"}
                      </button>
                    </div>

                    {stateForItem.message && <div className="or-message">{stateForItem.message}</div>}
                    {stateForItem.error && <div className="or-alert-inline">{stateForItem.error}</div>}

                    {!!stateForItem.candidates?.length && <div className="or-candidates">
                      {stateForItem.candidates.map(candidate => <div className="or-candidate" key={candidate.cnpj}>
                        <div className="or-candidate-copy">
                          <b>{candidate.tradeName || candidate.legalName || "Empresa sem nome fantasia"}</b>
                          <small>{candidate.legalName || "Razão social indisponível"} · {formatCnpj(candidate.cnpj)}</small>
                          <small>{[candidate.city, candidate.state, candidate.status, candidate.score + "% de similaridade"].filter(Boolean).join(" · ")}</small>
                        </div>
                        <button className="or-subbutton" type="button" disabled={!!stateForItem.loadingLookup} onClick={() => {
                          setCnpjInputs(current => ({ ...current, [key]: candidate.cnpj }));
                          void lookupCnpj(item, candidate.cnpj);
                        }}>Confirmar e consultar QSA</button>
                      </div>)}
                    </div>}

                    {registry && <div className="or-registry">
                      <div className="or-registry-head">
                        <div>
                          <b>{registry.tradeName || registry.legalName || "Empresa consultada"}</b>
                          <div className="or-message">{formatCnpj(registry.cnpj)} · {registry.status || "Situação não informada"}</div>
                        </div>
                        <span className="or-provider">{registry.source}</span>
                      </div>
                      <div className="or-registry-grid">
                        <div className="or-registry-cell"><small>RAZÃO SOCIAL</small><span>{registry.legalName || "—"}</span></div>
                        <div className="or-registry-cell"><small>NATUREZA JURÍDICA</small><span>{registry.legalNature || "—"}</span></div>
                        <div className="or-registry-cell"><small>PORTE</small><span>{registry.companySize || "—"}</span></div>
                        <div className="or-registry-cell"><small>ABERTURA</small><span>{formatDate(registry.openedAt)}</span></div>
                        <div className="or-registry-cell"><small>CAPITAL SOCIAL</small><span>{formatMoney(registry.capitalSocial)}</span></div>
                        <div className="or-registry-cell"><small>CNAE PRINCIPAL</small><span>{[registry.mainCnaeCode, registry.mainCnaeDescription].filter(Boolean).join(" · ") || "—"}</span></div>
                        <div className="or-registry-cell"><small>TELEFONE / E-MAIL CADASTRAL</small><span>{[registry.phone, registry.email].filter(Boolean).join(" · ") || "—"}</span></div>
                        <div className="or-registry-cell"><small>ENDEREÇO CADASTRAL</small><span>{registry.address || "—"}</span></div>
                      </div>
                      <div className="or-partners">
                        <div className="or-message"><b>QUADRO SOCIETÁRIO</b> · Selecione quem será o contato principal do pipeline.</div>
                        {registry.contacts.length === 0
                          ? <div className="or-message">A fonte não retornou integrantes do QSA para este CNPJ.</div>
                          : registry.contacts.map(contact => <label className="or-partner" key={contact.name + (contact.qualification || "")}>
                            <input
                              type="radio"
                              name={"primary-" + key}
                              checked={stateForItem.primaryName === contact.name}
                              onChange={() => patchResearch(key, { primaryName: contact.name })}
                            />
                            <span>
                              <b>{contact.name}</b>
                              <small>{[contact.qualification, contact.memberType, contact.entryDate ? "Entrada: " + formatDate(contact.entryDate) : ""].filter(Boolean).join(" · ")}</small>
                            </span>
                          </label>)}
                      </div>
                      <div className="or-message">Consulta realizada em {new Date(registry.checkedAt).toLocaleString("pt-BR")}. Não armazenamos CPF, faixa etária ou documento de sócios.</div>
                    </div>}
                  </div>
                </details>
              </div>
            </article>;
          })}
        </div>}

      {results.length > 0 && <div className="or-actions">
        <span className="or-info">{selected.length} selecionado(s)</span>
        <button className="or-button" type="button" disabled={!selected.length || importing} onClick={() => void importSelected()}>
          {importing ? "Importando…" : "Importar empresas e QSA para Novo lead"}
        </button>
      </div>}
    </div>}
  </section>;
}

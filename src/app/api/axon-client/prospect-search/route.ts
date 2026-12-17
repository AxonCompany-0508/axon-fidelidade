import { NextResponse } from "next/server";
import { criarClienteServidor } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type OsmElement = { type: string; id: number; lat?: number; lon?: number; center?: {lat:number;lon:number}; tags?: Record<string,string> };
type OverpassPayload = { remark?: string; elements?: OsmElement[] };

const CATEGORY_FILTERS: Record<string,string> = {
  burger: '["amenity"~"restaurant|fast_food"]',
  hamburg: '["amenity"~"restaurant|fast_food"]',
  lanche: '["amenity"~"restaurant|fast_food"]',
  restaurante: '["amenity"~"restaurant|fast_food"]',
  cafeteria: '["amenity"="cafe"]',
  café: '["amenity"="cafe"]',
  cafe: '["amenity"="cafe"]',
  clinica: '["healthcare"~"clinic|doctor"]',
  clínica: '["healthcare"~"clinic|doctor"]',
  dentista: '["healthcare"="dentist"]',
  academia: '["leisure"="fitness_centre"]',
  padaria: '["shop"="bakery"]',
  salão: '["shop"~"hairdresser|beauty"]',
  salao: '["shop"~"hairdresser|beauty"]'
};

// Prioriza a base regional da América do Sul; mantém provedores globais como contingência.
const OVERPASS_ENDPOINTS = [
  { name: "Dresel South America", url: "https://ovp.dresel.systems/api-sa/interpreter" },
  { name: "VK Maps", url: "https://maps.mail.ru/osm/tools/overpass/api/interpreter" },
  { name: "Private.coffee", url: "https://overpass.private.coffee/api/interpreter" }
] as const;

function categoryFilter(term: string) {
  const normalized = term.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const key = Object.keys(CATEGORY_FILTERS).find(item => normalized.includes(item.normalize("NFD").replace(/[\u0300-\u036f]/g,"")));
  return key ? CATEGORY_FILTERS[key] : '["name"]';
}
function clean(value?: string) { return value?.trim() || null; }

async function searchOverpass(query: string): Promise<{ payload: OverpassPayload; source: string }> {
  const failures: string[] = [];

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const response = await fetch(endpoint.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          "Accept": "application/json",
          "User-Agent": "AxonCentralComercial/1.0 (https://axon-clientes.vercel.app)",
          "Referer": "https://axon-clientes.vercel.app/"
        },
        body: new URLSearchParams({ data: query }).toString(),
        cache: "no-store",
        signal: AbortSignal.timeout(18000)
      });

      const responseText = await response.text();
      if (!response.ok) {
        failures.push(`${endpoint.name}: HTTP ${response.status}`);
        continue;
      }

      let payload: OverpassPayload;
      try {
        payload = JSON.parse(responseText) as OverpassPayload;
      } catch {
        // Algumas instâncias devolvem XML/HTML com erro interno e status HTTP 200.
        const detail = responseText.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
        failures.push(`${endpoint.name}: resposta inválida${detail ? ` (${detail})` : ""}`);
        continue;
      }

      if (payload.remark) {
        failures.push(`${endpoint.name}: ${payload.remark.slice(0, 140)}`);
        continue;
      }
      if (!Array.isArray(payload.elements)) {
        failures.push(`${endpoint.name}: estrutura JSON inesperada`);
        continue;
      }

      return { payload, source: endpoint.name };
    } catch (error) {
      const message = error instanceof Error ? error.message : "falha de conexão";
      failures.push(`${endpoint.name}: ${message.slice(0, 120)}`);
    }
  }

  // Não expõe detalhes internos dos provedores ao usuário final.
  console.error("[Axon prospect-search] Todas as instâncias Overpass falharam:", failures);
  throw new Error("As fontes públicas de mapas estão temporariamente indisponíveis. Nenhum lead foi importado. Tente novamente em alguns minutos.");
}

export async function POST(request: Request) {
  try {
    const supabase = await criarClienteServidor();
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) return NextResponse.json({error:"Sessão expirada. Entre novamente."},{status:401});

    const body = await request.json();
    const term = String(body.term || "").trim().slice(0,80);
    const city = String(body.city || "").trim().slice(0,80);
    const state = String(body.state || "SP").trim().toUpperCase().slice(0,2);
    const limit = Math.min(50,Math.max(1,Number(body.limit)||30));
    if (!term || !city) return NextResponse.json({error:"Informe o segmento e a cidade."},{status:400});
    const agencyId = String(body.agencyId || "").trim();
    if (!agencyId) return NextResponse.json({error:"Agência não informada."},{status:400});
    const { data: membership, error: memberError } = await supabase.from("axon_client_agency_members")
      .select("role").eq("agency_id",agencyId).eq("user_id",auth.user.id).maybeSingle();
    if (memberError || membership?.role !== "owner") return NextResponse.json({error:"A pesquisa está disponível somente para a conta proprietária da Axon."},{status:403});

    const locationQuery = [city,state,"Brazil"].filter(Boolean).join(", ");
    const geoResponse = await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q="+encodeURIComponent(locationQuery), {
      headers: {"User-Agent":"AxonCentralComercial/1.0 (https://axon-clientes.vercel.app)"}, next:{revalidate:86400}
    });
    if (!geoResponse.ok) throw new Error("O serviço de localização está indisponível. Tente novamente em instantes.");
    const geo = await geoResponse.json();
    if (!Array.isArray(geo) || !geo[0]?.boundingbox) return NextResponse.json({error:"Não encontrei essa cidade. Confira o nome e a sigla do estado."},{status:404});

    const [south,north,west,east] = geo[0].boundingbox.map(Number);
    const filter = categoryFilter(term);
    const query = `[out:json][timeout:15];nwr${filter}(${south},${west},${north},${east});out center ${limit};`;
    const { payload } = await searchOverpass(query);

    const elements: OsmElement[] = Array.isArray(payload.elements) ? payload.elements : [];
    const results = elements.map((item) => {
      const tags = item.tags || {};
      const lat = item.lat ?? item.center?.lat ?? null;
      const lon = item.lon ?? item.center?.lon ?? null;
      const name = clean(tags.name || tags.brand || tags.operator);
      if (!name) return null;
      const address = [tags["addr:street"],tags["addr:housenumber"],tags["addr:suburb"],tags["addr:city"]].filter(Boolean).join(", ") || null;
      const phone = clean(tags.phone || tags["contact:phone"] || tags.mobile || tags["contact:mobile"]);
      const websiteRaw = clean(tags.website || tags["contact:website"]);
      const website = websiteRaw ? (/^https?:\/\//i.test(websiteRaw) ? websiteRaw : "https://"+websiteRaw) : null;
      const instagram = clean(tags["contact:instagram"] || tags.instagram);
      const category = clean(tags.amenity || tags.shop || tags.healthcare || tags.leisure || term) || term;
      return {osm_id:String(item.id),osm_type:item.type,name,category,address,city,state,phone,website,instagram,latitude:lat,longitude:lon,maps_url:"https://www.openstreetmap.org/"+item.type+"/"+item.id};
    }).filter(Boolean);
    const unique = Array.from(new Map(results.map((item:any)=>[item.osm_type+":"+item.osm_id,item])).values()).slice(0,limit);
    return NextResponse.json({provider:"openstreetmap",results:unique});
  } catch (error) {
    return NextResponse.json({error:error instanceof Error?error.message:"Erro inesperado na pesquisa."},{status:500});
  }
}

import { NextResponse } from "next/server";
import { criarClienteServidor } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type OsmElement = { type: string; id: number; lat?: number; lon?: number; center?: {lat:number;lon:number}; tags?: Record<string,string> };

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

function categoryFilter(term: string) {
  const normalized = term.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const key = Object.keys(CATEGORY_FILTERS).find(item => normalized.includes(item.normalize("NFD").replace(/[\u0300-\u036f]/g,"")));
  return key ? CATEGORY_FILTERS[key] : '["name"]';
}

function clean(value?: string) { return value?.trim() || null; }

export async function POST(request: Request) {
  try {
    const supabase = criarClienteServidor();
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
      headers: {"User-Agent":"AxonCentralComercial/1.0 (lead research; https://axon-clientes.vercel.app)"}, next:{revalidate:86400}
    });
    if (!geoResponse.ok) throw new Error("O serviço de localização está indisponível. Tente novamente em instantes.");
    const geo = await geoResponse.json();
    if (!Array.isArray(geo) || !geo[0]?.boundingbox) return NextResponse.json({error:"Não encontrei essa cidade. Confira o nome e a sigla do estado."},{status:404});
    const [south,north,west,east] = geo[0].boundingbox.map(Number);
    const filter = categoryFilter(term);
    // A saída center inclui as tags e as coordenadas centrais de vias e relações.
    const query = '[out:json][timeout:20];(node'+filter+'('+south+','+west+','+north+','+east+');way'+filter+'('+south+','+west+','+north+','+east+');relation'+filter+'('+south+','+west+','+north+','+east+'););out center '+limit+';';
    let overpassResponse: Response | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      overpassResponse = await fetch("https://overpass.private.coffee/api/interpreter", {
        method:"POST",
        headers:{
          "Content-Type":"text/plain;charset=UTF-8",
          "Accept":"application/json",
          "User-Agent":"AxonCentralComercial/1.0 (https://axon-clientes.vercel.app)"
        },
        body:query,
        cache:"no-store",
        signal:AbortSignal.timeout(35000)
      });
      if (![502,503,504].includes(overpassResponse.status) || attempt === 1) break;
      await new Promise(resolve => setTimeout(resolve, 1800));
    }
    if (!overpassResponse) throw new Error("Não foi possível conectar à base de empresas. Tente novamente em instantes.");
    if (!overpassResponse.ok) {
      const status = overpassResponse.status;
      const retryAfter = overpassResponse.headers.get("retry-after");
      if (status === 429) {
        throw new Error(retryAfter
          ? `A base gratuita atingiu o limite temporário. Aguarde ${retryAfter} segundo(s) antes de pesquisar novamente.`
          : "A base gratuita está temporariamente limitando as consultas. Aguarde alguns minutos antes de tentar novamente.");
      }
      if ([502,503,504].includes(status)) throw new Error("A base de empresas está temporariamente indisponível. Seus dados já cadastrados continuam salvos; tente novamente em alguns minutos.");
      throw new Error(`A fonte de dados respondeu com erro (${status}). Tente novamente mais tarde.`);
    }

    // Não presumimos JSON: alguns proxies/instâncias retornam XML mesmo com HTTP 200.
    const responseText = await overpassResponse.text();
    let payload: {remark?:string;elements?:OsmElement[]};
    try {
      payload = JSON.parse(responseText);
    } catch {
      const contentType = overpassResponse.headers.get("content-type") || "desconhecido";
      if (/xml/i.test(contentType) || /^\s*<\?xml|^\s*<osm|^\s*<html/i.test(responseText)) {
        throw new Error("A base de mapas respondeu em XML em vez de JSON. A consulta foi recusada pela fonte externa; aguarde um pouco e tente novamente. Nenhum lead foi importado.");
      }
      throw new Error("A base de mapas retornou uma resposta inválida. Tente novamente em alguns minutos.");
    }
    if (payload.remark) throw new Error("A fonte de dados não conseguiu concluir esta pesquisa. Tente reduzir o limite ou pesquisar uma cidade menor.");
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

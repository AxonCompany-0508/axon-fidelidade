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

export default function OwnerLeadResearch({ agencyId, userId, onImported }: { agencyId: string; userId: string; onImported: () => Promise<void> }) {
  const supabase = useMemo(() => criarCliente(), []);
  const [term, setTerm] = useState("hamburguerias");
  const [city, setCity] = useState("Jaú");
  const [state, setState] = useState("SP");
  const [limit, setLimit] = useState("30");
  const [results, setResults] = useState<Prospect[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [searching, setSearching] = useState(false);
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(false);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setSearching(true); setError(""); setMessage(""); setResults([]); setSelected([]); setSearched(false);
    try {
      const cacheKey = "axon-prospect-v1:" + [term,city,state,limit].map(value => String(value).trim().toLocaleLowerCase("pt-BR")).join("|");
      let cached: { savedAt:number; results:Prospect[] } | null = null;
      try {
        const raw = window.localStorage.getItem(cacheKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Date.now() - parsed.savedAt < 6 * 60 * 60 * 1000 && Array.isArray(parsed.results)) cached = parsed;
          else window.localStorage.removeItem(cacheKey);
        }
      } catch { /* Cache local indisponível: segue com a pesquisa normal. */ }
      let found: Prospect[];
      if (cached) {
        found = cached.results;
        setMessage("Resultados recuperados do cache local (válidos por até 6 horas).");
      } else {
        const response = await fetch("/api/axon-client/prospect-search", {
          method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" },
          body: JSON.stringify({ term, city, state, limit: Number(limit), agencyId })
        });
        const responseText = await response.text();
        let data: {error?:string;results?:Prospect[]};
        try {
          data = JSON.parse(responseText);
        } catch {
          if (responseText.trimStart().startsWith("<")) {
            throw new Error("O servidor retornou uma página HTML em vez dos dados da pesquisa. Atualize a página e tente novamente; se persistir, avise o suporte Axon.");
          }
          throw new Error("O servidor retornou uma resposta inválida. Tente novamente em instantes.");
        }
        if (!response.ok) throw new Error(data.error || "Não foi possível pesquisar agora.");
        found = data.results || [];
        try { window.localStorage.setItem(cacheKey, JSON.stringify({ savedAt:Date.now(), results:found })); } catch { /* Cache é opcional. */ }
      }
      setResults(found); setSelected(found.map((item: Prospect) => item.osm_type + ":" + item.osm_id));
      setSearched(true);
      await supabase.from("axon_internal_prospect_searches").insert({
        agency_id: agencyId, query: term + " em " + city, city, state, segment: term,
        provider: "openstreetmap", result_count: found.length, searched_by: userId
      });
      if (!found.length) setMessage("Nenhuma empresa encontrada nessa região. Tente outro termo ou cidade.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na pesquisa.");
    } finally { setSearching(false); }
  }

  async function importSelected() {
    const chosen = results.filter(item => selected.includes(item.osm_type + ":" + item.osm_id));
    if (!chosen.length) return;
    setImporting(true); setError(""); setMessage("");
    try {
      const ids = chosen.map(item => item.osm_type + ":" + item.osm_id);
      const { data: existing, error: checkError } = await supabase.from("axon_internal_prospect_leads")
        .select("source_place_id,phone,company_name").eq("agency_id", agencyId).limit(2000);
      if (checkError) throw checkError;
      const existingIds = new Set((existing || []).map((row: {source_place_id:string|null}) => row.source_place_id).filter(Boolean));
      const existingPhones = new Set((existing || []).map((row: {phone:string|null}) => (row.phone || "").replace(/\\D/g,"")).filter((phone:string) => phone.length >= 8));
      const existingNames = new Set((existing || []).map((row: {company_name:string}) => row.company_name.trim().toLocaleLowerCase("pt-BR")));
      const fresh = chosen.filter(item => {
        const phone = (item.phone || "").replace(/\\D/g,"");
        return !existingIds.has(item.osm_type + ":" + item.osm_id) &&
          !(phone.length >= 8 && existingPhones.has(phone)) &&
          !existingNames.has(item.name.trim().toLocaleLowerCase("pt-BR"));
      });
      if (!fresh.length) { setMessage("Os leads selecionados já estão cadastrados. Nenhum duplicado foi criado."); return; }
      const payload = fresh.map(item => ({
        agency_id: agencyId, created_by: userId, company_name: item.name,
        phone: item.phone, whatsapp: item.phone, website: item.website, instagram: item.instagram,
        city: item.city || city, state: item.state || state, segment: item.category || term,
        source: "openstreetmap", source_place_id: item.osm_type + ":" + item.osm_id,
        google_maps_url: item.maps_url, status: "new", temperature: "warm",
        notes: "Encontrado pela pesquisa de prospecção da Axon. Fonte: OpenStreetMap."
      }));
      const { error: insertError } = await supabase.from("axon_internal_prospect_leads").insert(payload);
      if (insertError) throw insertError;
      setMessage(fresh.length + " lead(s) importado(s) em Novo lead. " + (chosen.length - fresh.length) + " duplicado(s) ignorado(s).");
      await onImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível importar os leads.");
    } finally { setImporting(false); }
  }

  const allSelected = results.length > 0 && selected.length === results.length;
  return <section className="or-wrap">
    <style jsx>{`
      .or-wrap{border:1px solid #3B2D22;border-radius:15px;background:linear-gradient(145deg,#1B1511,#120E0B);padding:18px;color:#FBF6EF}
      .or-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;margin-bottom:16px}.or-kicker{font-size:9px;letter-spacing:1.5px;color:#FF9A4E;font-weight:850}.or-head h3{font-size:20px;margin:5px 0}.or-head p{color:#A79A8E;font-size:11px;margin:0;line-height:1.5}
      .or-provider{font-size:9px;border:1px solid #47634A;color:#A6D7A9;border-radius:30px;padding:6px 9px;white-space:nowrap}
      .or-form{display:grid;grid-template-columns:1.4fr 1fr .55fr .45fr auto;gap:9px;align-items:end}.or-field{display:grid;gap:5px}.or-field label{font-size:9px;color:#B9AA9B;font-weight:700}.or-field input,.or-field select{width:100%;height:40px;border:1px solid #49382B;border-radius:8px;background:#100C09;color:#FBF6EF;padding:0 10px;font-size:11px;min-width:0}.or-button{height:40px;border:1px solid #FF9A4E;border-radius:9px;background:#FF7A18;color:#1B1008;padding:0 14px;font-size:11px;font-weight:800;cursor:pointer}.or-button:disabled{opacity:.5;cursor:wait}
      .or-info{font-size:10px;color:#A79A8E;line-height:1.5;margin:12px 0 0}.or-alert{margin-top:12px;padding:10px;border-radius:8px;font-size:11px}.or-alert.error{border:1px solid #E04A3F55;color:#FFB2AB;background:#E04A3F14}.or-alert.success{border:1px solid #16D2A644;color:#9BE8D2;background:#16D2A612}
      .or-results{margin-top:18px}.or-results-head{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px}.or-results-head strong{font-size:12px}.or-results-head span{font-size:10px;color:#A79A8E}.or-list{display:grid;gap:8px}.or-item{display:flex;align-items:flex-start;gap:10px;padding:12px;border:1px solid #3A2D24;border-radius:10px;background:#17110E}.or-item input{margin-top:3px;accent-color:#FF7A18}.or-copy{flex:1;min-width:0}.or-copy b{display:block;font-size:11px;line-height:1.4}.or-copy small{display:block;color:#A79A8E;font-size:9px;margin-top:4px;line-height:1.5;overflow-wrap:anywhere}.or-meta{display:flex;gap:10px;flex-wrap:wrap;margin-top:6px}.or-meta a{color:#FFB16F;font-size:9px;text-decoration:none}.or-empty{padding:24px;border:1px dashed #49382B;border-radius:10px;text-align:center;color:#A79A8E;font-size:11px;line-height:1.6}
      .or-actions{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:12px}.or-link{border:0;background:none;color:#FFB16F;font-size:10px;cursor:pointer;padding:5px}
      @media(max-width:850px){.or-form{grid-template-columns:1fr 1fr}.or-form .or-button{width:100%}}@media(max-width:520px){.or-wrap{padding:13px}.or-head{flex-direction:column}.or-form{grid-template-columns:1fr 1fr}.or-form .or-field:first-child{grid-column:1/-1}.or-form .or-button{grid-column:1/-1}.or-item{padding:10px}}
    `}</style>
    <div className="or-head"><div><span className="or-kicker">AXON · PROSPECÇÃO INTELIGENTE</span><h3>Buscar novos leads</h3><p>Pesquise empresas por segmento e cidade, revise os resultados e importe somente os contatos que fizerem sentido.</p></div><span className="or-provider">OpenStreetMap · sem chave paga</span></div>
    <form className="or-form" onSubmit={search}>
      <div className="or-field"><label>O que deseja encontrar?</label><input value={term} onChange={e=>setTerm(e.target.value)} required placeholder="Ex.: hamburguerias"/></div>
      <div className="or-field"><label>Cidade</label><input value={city} onChange={e=>setCity(e.target.value)} required placeholder="Ex.: Jaú"/></div>
      <div className="or-field"><label>Estado</label><input value={state} onChange={e=>setState(e.target.value.toUpperCase())} maxLength={2}/></div>
      <div className="or-field"><label>Limite</label><select value={limit} onChange={e=>setLimit(e.target.value)}><option value="10">10</option><option value="20">20</option><option value="30">30</option><option value="50">50</option></select></div>
      <button className="or-button" disabled={searching}>{searching?"Pesquisando…":"Pesquisar empresas"}</button>
    </form>
    <p className="or-info">A pesquisa utiliza dados abertos do OpenStreetMap (© contribuidores do OpenStreetMap). A cobertura varia conforme a cidade e o cadastro local; telefone, site e Instagram só aparecem quando foram publicados na base.</p>
    {error&&<div className="or-alert error">{error}</div>}{message&&<div className="or-alert success">{message}</div>}
    {searched&&<div className="or-results"><div className="or-results-head"><div><strong>{results.length} resultado(s) encontrado(s)</strong><span> · Selecione os que deseja adicionar à etapa Novo lead</span></div><button className="or-link" type="button" onClick={()=>setSelected(allSelected?[]:results.map(item=>item.osm_type+":"+item.osm_id))}>{allSelected?"Desmarcar todos":"Selecionar todos"}</button></div>
      {results.length===0?<div className="or-empty">Nenhuma empresa encontrada. Experimente outro termo ou município.</div>:<div className="or-list">{results.map(item=>{const key=item.osm_type+":"+item.osm_id;return <label className="or-item" key={key}><input type="checkbox" checked={selected.includes(key)} onChange={e=>setSelected(current=>e.target.checked?[...current,key]:current.filter(id=>id!==key))}/><span className="or-copy"><b>{item.name}</b><small>{item.category} · {item.address||item.city}</small><small>{[item.phone,item.website,item.instagram].filter(Boolean).join(" · ")||"Sem telefone ou site informado na fonte"}</small><span className="or-meta">{item.website&&<a href={item.website} target="_blank" rel="noreferrer">Site</a>}{item.maps_url&&<a href={item.maps_url} target="_blank" rel="noreferrer">Ver no mapa</a>}</span></span></label>})}</div>}
      {results.length>0&&<div className="or-actions"><span className="or-info">{selected.length} selecionado(s)</span><button className="or-button" disabled={!selected.length||importing} onClick={()=>void importSelected()}>{importing?"Importando…":"Importar selecionados para Novo lead"}</button></div>}
    </div>}
  </section>;
}

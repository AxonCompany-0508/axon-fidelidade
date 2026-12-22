"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";

type PlanStep = { step_key: string; specialist_key: string; step_order: number; objective: string; requires_evidence: boolean };
type Mission = {
  id: string; title: string; brief: string; objective: string;
  target_segment: string | null; target_city: string | null; target_state: string | null;
  target_count: number; autonomy_mode: string; priority: string; status: string; created_at: string;
  latest_run?: { id: string; status: string; plan: unknown; created_at: string } | null;
};
type CreatedMission = { mission_id: string; run_id: string; step_count: number; status: string; plan: { version: string; steps: PlanStep[] } };

const objectives = [
  ["lead_generation", "Encontrar e qualificar empresas"],
  ["market_mapping", "Mapear mercado e segmentos"],
  ["company_intelligence", "Investigar uma empresa"],
  ["social_selling", "Planejar social selling"],
  ["competitor_mapping", "Mapear concorrentes"],
  ["pipeline_strategy", "Analisar o pipeline comercial"],
  ["custom", "Missão personalizada"]
] as const;
const specialistNames: Record<string,string> = {
  orchestrator:"Orquestrador", market_intelligence:"Inteligência de mercado",
  lead_research:"Pesquisa de empresas", company_intelligence:"Inteligência empresarial",
  digital_presence:"Presença digital", competitor_intelligence:"Inteligência competitiva",
  opportunity_scoring:"Qualificação e prioridade", social_selling:"Social selling",
  growth_learning:"Aprendizagem comercial", quality_assurance:"Auditoria de qualidade"
};
const statusNames: Record<string,string> = {
  planned:"Plano criado", queued:"Na fila", running:"Em execução",
  awaiting_review:"Aguardando revisão", completed:"Concluída", failed:"Falhou",
  paused:"Pausada", cancelled:"Cancelada", draft:"Rascunho"
};
const initialForm = {
  title:"", brief:"", objective:"lead_generation", targetSegment:"",
  targetCity:"", targetState:"SP", targetCount:"30",
  autonomyMode:"research_and_recommend", priority:"normal"
};
const panel: CSSProperties = { border:"1px solid #362B24", borderRadius:13, background:"linear-gradient(145deg,#1B1511,#120E0B)", padding:15, minWidth:0 };
const field: CSSProperties = { width:"100%", minWidth:0, border:"1px solid #49382B", borderRadius:8, background:"#100C09", color:"#FBF6EF", padding:"10px", fontSize:11 };
const muted: CSSProperties = { color:"#A79A8E", fontSize:10, lineHeight:1.55 };
const primary: CSSProperties = { border:"1px solid #FF9A4E", borderRadius:8, background:"#FF7A18", color:"#1B1008", minHeight:40, padding:"0 14px", fontSize:10, fontWeight:800, cursor:"pointer" };

function stepsFrom(value: unknown): PlanStep[] {
  return Array.isArray(value) ? value as PlanStep[] : [];
}
function dateLabel(value: string) {
  return new Intl.DateTimeFormat("pt-BR",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}).format(new Date(value));
}

export default function OwnerProspectIntelligence() {
  const [missions,setMissions] = useState<Mission[]>([]);
  const [form,setForm] = useState(initialForm);
  const [selectedId,setSelectedId] = useState("");
  const [created,setCreated] = useState<CreatedMission|null>(null);
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/axon-client/prospect-intelligence/missions?limit=50",{cache:"no-store",headers:{Accept:"application/json"}});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Não foi possível carregar as missões.");
      const rows = Array.isArray(data.missions) ? data.missions as Mission[] : [];
      setMissions(rows);
      setSelectedId(current => current || rows[0]?.id || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar o AXON PROSPECT.");
    } finally {
      setLoading(false);
    }
  },[]);
  useEffect(()=>{ void load(); },[load]);

  const selected = useMemo(()=>missions.find(item=>item.id===selectedId)||null,[missions,selectedId]);
  const selectedSteps = useMemo(()=>stepsFrom(selected?.latest_run?.plan),[selected]);
  const plannedCount = missions.filter(item=>item.status==="planned").length;
  const completedCount = missions.filter(item=>item.status==="completed").length;

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true); setError(""); setNotice(""); setCreated(null);
    try {
      const response = await fetch("/api/axon-client/prospect-intelligence/missions",{
        method:"POST",
        headers:{"Content-Type":"application/json",Accept:"application/json"},
        body:JSON.stringify({...form,targetCount:Number(form.targetCount),targetProfile:{}})
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Não foi possível criar a missão.");
      const mission = data.mission as CreatedMission;
      setCreated(mission);
      setForm(initialForm);
      setNotice("Missão criada. O plano de especialistas foi salvo na Central Comercial.");
      await load();
      if (mission.mission_id) setSelectedId(mission.mission_id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao criar a missão.");
    } finally {
      setSaving(false);
    }
  }

  const statStyle: CSSProperties = { border:"1px solid #362B24", borderRadius:10, background:"#19130F", padding:12 };
  const stepStyle: CSSProperties = { display:"grid", gridTemplateColumns:"25px minmax(0,1fr)", gap:8, padding:9, border:"1px solid #342920", borderRadius:8, background:"#100C09" };
  const numberStyle: CSSProperties = { width:23, height:23, display:"grid", placeItems:"center", borderRadius:7, background:"#FF7A181A", color:"#FFB16F", fontSize:9, fontWeight:850 };

  function renderSteps(items:PlanStep[]) {
    return <div style={{display:"grid",gap:7,marginTop:10}}>
      {items.map(step=><div key={step.step_key} style={stepStyle}>
        <span style={numberStyle}>{step.step_order}</span>
        <div><b style={{fontSize:10}}>{specialistNames[step.specialist_key]||step.specialist_key}</b><p style={{...muted,margin:"4px 0 0",fontSize:9}}>{step.objective}</p></div>
      </div>)}
    </div>;
  }

  return <section style={{color:"#FBF6EF",minWidth:0}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-end",gap:14,flexWrap:"wrap",marginBottom:17}}>
      <div>
        <span style={{color:"#FF9A4E",fontSize:9,fontWeight:850,letterSpacing:1.7}}>AXON · INTELIGÊNCIA COMERCIAL</span>
        <h3 style={{fontSize:26,fontWeight:850,letterSpacing:-.7,margin:"7px 0"}}>AXON PROSPECT INTELLIGENCE</h3>
        <p style={{...muted,maxWidth:720,margin:0}}>Transforme objetivos comerciais em missões estruturadas, com especialistas, evidências e critérios de qualidade.</p>
      </div>
      <span style={{border:"1px solid #5A4632",borderRadius:99,padding:"7px 10px",color:"#FFC18B",fontSize:9,fontWeight:800}}>NÚCLEO DE MISSÕES · V1</span>
    </div>

    {error&&<div style={{padding:10,marginBottom:10,borderRadius:8,border:"1px solid #E04A3F55",background:"#E04A3F14",color:"#FFB2AB",fontSize:10}}>{error}</div>}
    {notice&&<div style={{padding:10,marginBottom:10,borderRadius:8,border:"1px solid #16D2A644",background:"#16D2A612",color:"#9BE8D2",fontSize:10}}>{notice}</div>}

    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(95px,1fr))",gap:9,marginBottom:13}}>
      <div style={statStyle}><span style={{...muted,fontSize:8,fontWeight:800,letterSpacing:.8}}>MISSÕES REGISTRADAS</span><strong style={{display:"block",fontSize:23,marginTop:6}}>{missions.length}</strong></div>
      <div style={statStyle}><span style={{...muted,fontSize:8,fontWeight:800,letterSpacing:.8}}>PLANOS AGUARDANDO EXECUÇÃO</span><strong style={{display:"block",fontSize:23,marginTop:6}}>{plannedCount}</strong></div>
      <div style={statStyle}><span style={{...muted,fontSize:8,fontWeight:800,letterSpacing:.8}}>MISSÕES CONCLUÍDAS</span><strong style={{display:"block",fontSize:23,marginTop:6}}>{completedCount}</strong></div>
    </div>

    {created&&<div style={{...panel,marginBottom:12}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}>
        <div><span style={{color:"#FF9A4E",fontSize:9,fontWeight:850,letterSpacing:1.2}}>PLANO SALVO</span><h4 style={{margin:"5px 0",fontSize:13}}>Missão criada com {created.step_count} etapas</h4></div>
        <span style={{color:"#FFC18B",fontSize:9,fontWeight:800}}>PLANEJADA</span>
      </div>
      {renderSteps(created.plan.steps)}
    </div>}

    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,320px),1fr))",gap:12,alignItems:"start"}}>
      <div style={panel}>
        <h4 style={{fontSize:12,fontWeight:800,margin:"0 0 12px"}}>Definir nova missão comercial</h4>
        <form onSubmit={submit} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,200px),1fr))",gap:10}}>
          <label style={{gridColumn:"1 / -1",display:"grid",gap:5,fontSize:9,fontWeight:750,color:"#D8C9BA"}}>Nome da missão *
            <input required maxLength={180} style={field} value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="Ex.: Expansão comercial em clínicas odontológicas"/>
          </label>
          <label style={{gridColumn:"1 / -1",display:"grid",gap:5,fontSize:9,fontWeight:750,color:"#D8C9BA"}}>O que o agente precisa descobrir ou entregar? *
            <textarea required minLength={12} maxLength={10000} style={{...field,minHeight:100,resize:"vertical"}} value={form.brief} onChange={e=>setForm({...form,brief:e.target.value})} placeholder="Descreva o resultado esperado, o perfil ideal de empresa e os critérios de oportunidade."/>
            <span style={{...muted,fontSize:8}}>Quanto mais contexto e critérios objetivos, melhor será o planejamento.</span>
          </label>
          <label style={{display:"grid",gap:5,fontSize:9,fontWeight:750,color:"#D8C9BA"}}>Objetivo principal
            <select style={field} value={form.objective} onChange={e=>setForm({...form,objective:e.target.value})}>{objectives.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>
          </label>
          <label style={{display:"grid",gap:5,fontSize:9,fontWeight:750,color:"#D8C9BA"}}>Segmento
            <input maxLength={120} style={field} value={form.targetSegment} onChange={e=>setForm({...form,targetSegment:e.target.value})} placeholder="Clínicas, restaurantes..."/>
          </label>
          <label style={{display:"grid",gap:5,fontSize:9,fontWeight:750,color:"#D8C9BA"}}>Cidade
            <input maxLength={120} style={field} value={form.targetCity} onChange={e=>setForm({...form,targetCity:e.target.value})} placeholder="Jaú"/>
          </label>
          <label style={{display:"grid",gap:5,fontSize:9,fontWeight:750,color:"#D8C9BA"}}>Estado
            <input maxLength={2} style={field} value={form.targetState} onChange={e=>setForm({...form,targetState:e.target.value.toUpperCase()})}/>
          </label>
          <label style={{display:"grid",gap:5,fontSize:9,fontWeight:750,color:"#D8C9BA"}}>Quantidade de empresas
            <input type="number" min={1} max={200} step={1} style={field} value={form.targetCount} onChange={e=>setForm({...form,targetCount:e.target.value})}/>
          </label>
          <label style={{display:"grid",gap:5,fontSize:9,fontWeight:750,color:"#D8C9BA"}}>Autonomia planejada
            <select style={field} value={form.autonomyMode} onChange={e=>setForm({...form,autonomyMode:e.target.value})}>
              <option value="research_only">Pesquisar e analisar</option>
              <option value="research_and_recommend">Pesquisar e recomendar</option>
              <option value="internal_actions_with_approval">Ações internas com aprovação</option>
            </select>
          </label>
          <label style={{display:"grid",gap:5,fontSize:9,fontWeight:750,color:"#D8C9BA"}}>Prioridade
            <select style={field} value={form.priority} onChange={e=>setForm({...form,priority:e.target.value})}>
              <option value="low">Baixa</option><option value="normal">Normal</option><option value="high">Alta</option>
            </select>
          </label>
          <div style={{gridColumn:"1 / -1",display:"flex",justifyContent:"flex-end"}}>
            <button type="submit" style={primary} disabled={saving}>{saving?"Criando plano...":"Criar missão e gerar plano"}</button>
          </div>
        </form>
        <div style={{marginTop:12,padding:11,border:"1px solid #5B472E",borderRadius:9,background:"#20180F",color:"#D7C4AE",fontSize:9,lineHeight:1.55}}>
          Esta versão cria e salva o plano de trabalho. As pesquisas autônomas e os workers ainda não são iniciados. Nenhuma mensagem, publicação ou ação externa é executada.
        </div>
      </div>

      <div style={panel}>
        <h4 style={{fontSize:12,fontWeight:800,margin:"0 0 12px"}}>Missões recentes</h4>
        {loading?<div style={{...muted,padding:18,textAlign:"center"}}>Carregando missões...</div>:missions.length===0?
          <div style={{...muted,padding:18,textAlign:"center",border:"1px dashed #49382B",borderRadius:9}}>Nenhuma missão criada ainda. Defina um objetivo para iniciar a inteligência comercial da Axon.</div>:
          <div style={{display:"grid",gap:8}}>
            {missions.map(mission=><button key={mission.id} type="button" onClick={()=>{setSelectedId(mission.id);setCreated(null);}} style={{textAlign:"left",padding:11,border:"1px solid "+(selectedId===mission.id?"#D87A35":"#3B2D22"),borderRadius:9,background:selectedId===mission.id?"#24180F":"#15100D",color:"#FBF6EF",cursor:"pointer"}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8}}><b style={{fontSize:10,lineHeight:1.45}}>{mission.title}</b><span style={{fontSize:8,color:"#FFC18B",whiteSpace:"nowrap"}}>{statusNames[mission.status]||mission.status}</span></div>
              <small style={{display:"block",marginTop:5,color:"#A79A8E",fontSize:8}}>{[mission.target_segment,mission.target_city,mission.target_state].filter(Boolean).join(" · ")||objectives.find(([key])=>key===mission.objective)?.[1]||mission.objective}</small>
              <small style={{display:"block",marginTop:4,color:"#897B70",fontSize:8}}>{mission.target_count} empresas · {dateLabel(mission.created_at)} · {stepsFrom(mission.latest_run?.plan).length} etapas</small>
            </button>)}
          </div>
        }

        {selected&&<div style={{marginTop:14}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,marginBottom:8}}><b style={{fontSize:10}}>Plano da missão selecionada</b><span style={{fontSize:8,color:"#FFC18B"}}>{statusNames[selected.latest_run?.status||selected.status]||selected.status}</span></div>
          {selectedSteps.length===0?<div style={{...muted,padding:14,border:"1px dashed #49382B",borderRadius:8}}>O plano ainda não possui etapas registradas.</div>:renderSteps(selectedSteps)}
        </div>}
      </div>
    </div>
  </section>;
}

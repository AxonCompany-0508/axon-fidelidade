"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { criarCliente } from "@/lib/supabase/client";
import OwnerLeadResearch from "./OwnerLeadResearch";
import OwnerProspectImport from "./OwnerProspectImport";
import OwnerProspectIntelligence from "./OwnerProspectIntelligence";

type Lead = {
  id: string; agency_id: string; company_name: string; contact_name: string | null;
  phone: string | null; whatsapp: string | null; email: string | null; website: string | null;
  instagram: string | null; city: string | null; state: string | null; segment: string | null;
  source: string; status: string; temperature: string; service_interest: string | null;
  estimated_value: number | null; notes: string | null; next_follow_up_at: string | null;
  last_contact_at: string | null; created_at: string; updated_at: string;
  cnpj: string | null; legal_name: string | null; registration_status: string | null;
  legal_nature: string | null; company_size: string | null; main_cnae: string | null;
  main_cnae_description: string | null; capital_social: number | null; opened_at: string | null;
  registry_source: string | null; registry_checked_at: string | null;
  trade_name?: string | null; address?: string | null; contact_role?: string | null;
  source_urls?: string[] | null; verification_status?: string | null; evidence_notes?: string | null;
  researched_at?: string | null; import_batch_id?: string | null;
};
type CompanyContact = {
  id: string; lead_id: string; full_name: string; qualification: string | null;
  member_type: string | null; entry_date: string | null; is_primary: boolean; source: string;
};
type Activity = { id: string; lead_id: string; activity_type: string; channel: string | null; outcome: string | null; notes: string | null; occurred_at: string };
type Task = { id: string; lead_id: string | null; title: string; due_at: string; priority: string; completed_at: string | null };
const stages = [
  ["new","Novo lead"],["contacted","Primeiro contato"],["follow_up","Follow-up"],
  ["qualified","Qualificado"],["meeting","Reunião agendada"],["proposal","Proposta / negociação"]
] as const;
const terminalStages = [["won","Fechado"],["lost","Perdido"]] as const;
const normalizeStage = (v: string) => v === "awaiting_reply" ? "follow_up" : v === "negotiation" ? "proposal" : v;
const stageName = (v: string) => stages.find(([key]) => key === normalizeStage(v))?.[1] || terminalStages.find(([key]) => key === v)?.[1] || v;
const money = (v: number | null) => v == null ? "—" : v.toLocaleString("pt-BR",{style:"currency",currency:"BRL",maximumFractionDigits:0});
const dateTime = (v: string) => new Intl.DateTimeFormat("pt-BR",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"}).format(new Date(v));
const dateOnly = (v: string) => new Intl.DateTimeFormat("pt-BR",{day:"2-digit",month:"short",year:"numeric"}).format(new Date(v+"T12:00:00"));
function normalizeCnpj(value: string) { return value.replace(/[^a-z0-9]/gi,"").toUpperCase(); }
function isValidCnpj(value: string) {
  const cnpj = normalizeCnpj(value);
  if (!/^[A-Z0-9]{12}[0-9]{2}$/.test(cnpj)) return false;
  let allCharactersEqual = true;
  for (let index = 1; index < cnpj.length; index++) {
    if (cnpj[index] !== cnpj[0]) {
      allCharactersEqual = false;
      break;
    }
  }
  if (allCharactersEqual) return false;
  const digit = (base: string, weights: number[]) => {
    let sum = 0;
    for (let index = 0; index < base.length; index++) {
      sum += (base.charCodeAt(index) - 48) * weights[index];
    }
    const remainder = sum % 11;
    return remainder < 2 ? 0 : 11 - remainder;
  };
  const first = digit(cnpj.slice(0,12),[5,4,3,2,9,8,7,6,5,4,3,2]);
  const second = digit(cnpj.slice(0,12) + first,[6,5,4,3,2,9,8,7,6,5,4,3,2]);
  return cnpj.endsWith(String(first) + String(second));
}
const emptyLead = { company_name:"",cnpj:"",contact_name:"",phone:"",whatsapp:"",email:"",website:"",instagram:"",city:"",state:"SP",segment:"",source:"manual",status:"new",temperature:"warm",service_interest:"",estimated_value:"",notes:"",next_follow_up_at:"" };

export default function OwnerProspectingCRM({ agencyId, userId }: { agencyId: string; userId: string }) {
  const supabase = useMemo(() => criarCliente(), []);
  const [leads,setLeads] = useState<Lead[]>([]);
  const [activities,setActivities] = useState<Activity[]>([]);
  const [tasks,setTasks] = useState<Task[]>([]);
  const [companyContacts,setCompanyContacts] = useState<CompanyContact[]>([]);
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [query,setQuery] = useState("");
  const [stageFilter,setStageFilter] = useState("all");
  const [sourceFilter,setSourceFilter] = useState("all");
  const [view,setView] = useState<"pipeline"|"leads"|"agenda"|"research"|"import"|"intelligence">("pipeline");
  const [modal,setModal] = useState(false);
  const [selected,setSelected] = useState<Lead|null>(null);
  const [form,setForm] = useState(emptyLead);
  const [activityForm,setActivityForm] = useState({activity_type:"whatsapp",outcome:"",notes:""});
  const [taskForm,setTaskForm] = useState({title:"",due_at:"",priority:"normal"});
  const [detailTab,setDetailTab] = useState<"overview"|"history">("overview");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    const [l,a,t,contacts] = await Promise.all([
      supabase.from("axon_internal_prospect_leads").select("*").eq("agency_id",agencyId).order("updated_at",{ascending:false}).limit(500),
      supabase.from("axon_internal_prospect_activities").select("id,lead_id,activity_type,channel,outcome,notes,occurred_at").eq("agency_id",agencyId).order("occurred_at",{ascending:false}).limit(500),
      supabase.from("axon_internal_prospect_tasks").select("id,lead_id,title,due_at,priority,completed_at").eq("agency_id",agencyId).order("due_at",{ascending:true}).limit(300),
      supabase.from("axon_internal_prospect_company_contacts").select("id,lead_id,full_name,qualification,member_type,entry_date,is_primary,source").eq("agency_id",agencyId).order("created_at",{ascending:true}).limit(1500)
    ]);
    const issue = l.error || a.error || t.error || contacts.error;
    if(issue) setError(issue.message);
    else {
      setLeads((l.data||[]) as Lead[]);
      setActivities((a.data||[]) as Activity[]);
      setTasks((t.data||[]) as Task[]);
      setCompanyContacts((contacts.data||[]) as CompanyContact[]);
    }
    setLoading(false);
  },[agencyId,supabase]);
  useEffect(()=>{ void load(); },[load]);

  const filtered = leads.filter(x => {
    const relatedNames = companyContacts.filter(contact => contact.lead_id===x.id).map(contact => contact.full_name);
    const hay = [x.company_name,x.legal_name,x.cnpj,x.contact_name,...relatedNames,x.phone,x.whatsapp,x.email,x.instagram,x.city,x.segment].filter(Boolean).join(" ").toLowerCase();
    return (stageFilter==="all" || normalizeStage(x.status)===stageFilter || x.status===stageFilter) && (sourceFilter==="all" || x.source===sourceFilter) && hay.includes(query.toLowerCase());
  });
  const openTasks = tasks.filter(t=>!t.completed_at);
  const overdueTasks = openTasks.filter(t=>new Date(t.due_at)<new Date());
  const dueToday = openTasks.filter(t=>new Date(t.due_at).toDateString()===new Date().toDateString());
  const activeLeads = leads.filter(l=>!["won","lost"].includes(l.status));
  const hotLeads = activeLeads.filter(l=>l.temperature==="hot");
  const totalPipeline = activeLeads.reduce((s,l)=>s+(Number(l.estimated_value)||0),0);
  const selectedActivities = selected ? activities.filter(a=>a.lead_id===selected.id) : [];
  const selectedTasks = selected ? tasks.filter(t=>t.lead_id===selected.id) : [];

  function startCreate(){ setSelected(null); setForm(emptyLead); setModal(true); setError(""); }
  function editLead(lead:Lead){ setSelected(lead); setForm({
    company_name:lead.company_name||"",cnpj:lead.cnpj||"",contact_name:lead.contact_name||"",phone:lead.phone||"",whatsapp:lead.whatsapp||"",
    email:lead.email||"",website:lead.website||"",instagram:lead.instagram||"",city:lead.city||"",state:lead.state||"SP",
    segment:lead.segment||"",source:lead.source||"manual",status:lead.status||"new",temperature:lead.temperature||"warm",
    service_interest:lead.service_interest||"",estimated_value:lead.estimated_value==null?"":String(lead.estimated_value),
    notes:lead.notes||"",next_follow_up_at:lead.next_follow_up_at?new Date(lead.next_follow_up_at).toISOString().slice(0,16):""
  }); setModal(true); setError(""); }
  async function saveLead(e:FormEvent){ e.preventDefault(); setBusy(true); setError(""); setNotice("");
    const normalizedCnpj = normalizeCnpj(form.cnpj);
    if (normalizedCnpj && !isValidCnpj(normalizedCnpj)) {
      setError("O CNPJ informado não passou na validação dos dígitos verificadores.");
      setBusy(false);
      return;
    }
    const payload = {...form,cnpj:normalizedCnpj || null,agency_id:agencyId,created_by:userId,company_name:form.company_name.trim(),estimated_value:form.estimated_value?Number(form.estimated_value):null,next_follow_up_at:form.next_follow_up_at?new Date(form.next_follow_up_at).toISOString():null,updated_at:new Date().toISOString()};
    const result = selected ? await supabase.from("axon_internal_prospect_leads").update(payload).eq("id",selected.id).eq("agency_id",agencyId).select("*").single() : await supabase.from("axon_internal_prospect_leads").insert(payload).select("*").single();
    if(result.error){setError(result.error.message);setBusy(false);return;}
    setModal(false);setSelected(result.data as Lead);setNotice(selected?"Lead atualizado.":"Lead cadastrado na sua base comercial.");await load();setBusy(false);
  }
  async function changeStage(lead:Lead,status:string){ setError(""); const result=await supabase.from("axon_internal_prospect_leads").update({status,updated_at:new Date().toISOString(),closed_at:["won","lost"].includes(status)?new Date().toISOString():null}).eq("id",lead.id).eq("agency_id",agencyId);
    if(result.error){setError(result.error.message);return;}
    await supabase.from("axon_internal_prospect_activities").insert({agency_id:agencyId,lead_id:lead.id,activity_type:"stage_change",channel:"Axon",outcome:stageName(status),notes:"Etapa alterada no pipeline.",created_by:userId});
    setNotice(lead.company_name+" movido para "+stageName(status)+".");await load();
  }
  async function addActivity(e:FormEvent){e.preventDefault();if(!selected)return;setBusy(true);const now=new Date().toISOString();
    const [a,l]=await Promise.all([
      supabase.from("axon_internal_prospect_activities").insert({agency_id:agencyId,lead_id:selected.id,activity_type:activityForm.activity_type,channel:activityForm.activity_type,outcome:activityForm.outcome||null,notes:activityForm.notes||null,occurred_at:now,created_by:userId}),
      supabase.from("axon_internal_prospect_leads").update({last_contact_at:now,updated_at:now,status:selected.status==="new"?"contacted":selected.status}).eq("id",selected.id).eq("agency_id",agencyId)
    ]);
    if(a.error||l.error)setError(a.error?.message||l.error?.message||"Não foi possível registrar a atividade.");
    else {setActivityForm({activity_type:"whatsapp",outcome:"",notes:""});setNotice("Interação adicionada ao histórico.");await load();}
    setBusy(false);
  }
  async function addTask(e:FormEvent){e.preventDefault();if(!selected)return;setBusy(true);
    const r=await supabase.from("axon_internal_prospect_tasks").insert({agency_id:agencyId,lead_id:selected.id,title:taskForm.title,due_at:new Date(taskForm.due_at).toISOString(),priority:taskForm.priority,created_by:userId});
    if(r.error)setError(r.error.message);else{setTaskForm({title:"",due_at:"",priority:"normal"});setNotice("Follow-up adicionado à agenda.");await load();}
    setBusy(false);
  }
  async function completeTask(task:Task){const r=await supabase.from("axon_internal_prospect_tasks").update({completed_at:new Date().toISOString()}).eq("id",task.id).eq("agency_id",agencyId);if(r.error)setError(r.error.message);else await load();}
  async function deleteLead(lead:Lead){if(!window.confirm("Excluir definitivamente "+lead.company_name+" e seu histórico comercial?"))return;const r=await supabase.from("axon_internal_prospect_leads").delete().eq("id",lead.id).eq("agency_id",agencyId);if(r.error)setError(r.error.message);else{setSelected(null);setNotice("Lead excluído.");await load();}}

  return <div className="op-crm">
    <style jsx>{`
      .op-crm{color:#FBF6EF;min-width:0}.op-crm *{box-sizing:border-box}.op-crm button,.op-crm input,.op-crm select,.op-crm textarea{font:inherit}
      .op-hero{display:flex;align-items:flex-end;justify-content:space-between;gap:18px;margin-bottom:22px}.op-kicker{font-size:9px;font-weight:850;letter-spacing:1.7px;color:#FF9A4E}.op-hero h2{font:800 clamp(25px,3vw,34px)/1.1 "Bricolage Grotesque",Inter,sans-serif;letter-spacing:-1px;margin:8px 0}.op-hero p{margin:0;color:#A79A8E;font-size:12px;line-height:1.55}
      .op-primary,.op-secondary,.op-tab,.op-icon-button{border-radius:10px;cursor:pointer;font-weight:750}.op-primary{border:1px solid #FF9A4E;background:#FF7A18;color:#1B1008;min-height:42px;padding:0 15px}.op-secondary{border:1px solid #49382B;background:#17110E;color:#E8DCCE;min-height:38px;padding:0 12px}.op-primary:disabled{opacity:.5}
      .op-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:16px}.op-stat{padding:15px;border:1px solid #362B24;border-radius:13px;background:linear-gradient(145deg,#1D1712,#17110E);min-width:0}.op-stat span{display:block;color:#A79A8E;font-size:9px;font-weight:750;letter-spacing:.8px}.op-stat strong{display:block;margin-top:9px;font:800 25px "Bricolage Grotesque",sans-serif}.op-stat small{display:block;margin-top:4px;color:#76695F;font-size:9px}
      .op-toolbar{display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin:16px 0}.op-tabs{display:flex;gap:5px;padding:4px;border:1px solid #362B24;border-radius:11px;background:#130F0C}.op-tab{border:0;background:transparent;color:#A79A8E;padding:9px 13px;font-size:11px}.op-tab.active{background:#FF7A181D;color:#FFB16F}.op-search{height:39px;min-width:180px;flex:1;border:1px solid #362B24;border-radius:9px;background:#120E0B;color:#FBF6EF;padding:0 12px;font-size:12px;outline:none}.op-select,.op-input{height:39px;border:1px solid #362B24;border-radius:9px;background:#120E0B;color:#FBF6EF;padding:0 10px;font-size:11px;min-width:0}.op-search:focus,.op-select:focus,.op-input:focus,.op-field textarea:focus{border-color:#FF7A18;outline:none}
      .op-board{display:grid;grid-template-columns:repeat(6,minmax(190px,1fr));gap:10px;overflow-x:auto;padding:2px 1px 12px;align-items:start}.op-column{min-width:210px;border:1px solid #30251E;border-radius:12px;background:#15100D;overflow:hidden}.op-column-head{display:flex;align-items:center;justify-content:space-between;padding:12px;border-bottom:1px solid #30251E}.op-column-head b{font-size:11px}.op-column-head span{font-size:10px;color:#A79A8E;background:#FFFFFF0A;border-radius:20px;padding:3px 7px}.op-column-body{display:grid;gap:8px;padding:8px;min-height:100px}.op-lead-card{width:100%;text-align:left;border:1px solid #3B2D22;border-radius:10px;background:linear-gradient(145deg,#211912,#18120E);color:#FBF6EF;padding:11px;cursor:pointer}.op-lead-card:hover{border-color:#A75A28}.op-lead-top{display:flex;align-items:center;justify-content:space-between;gap:8px}.op-lead-top b{font-size:11px;line-height:1.4}.op-temp{font-size:8px;font-weight:800;text-transform:uppercase;border-radius:20px;padding:4px 6px;background:#FFFFFF0D;color:#B5A99D;white-space:nowrap}.op-temp.hot{background:#E75C321C;color:#FF9A83}.op-temp.warm{background:#FF9A4E1B;color:#FFC18B}.op-lead-card small{display:block;margin-top:7px;color:#A79A8E;font-size:9px}.op-lead-meta{display:flex;justify-content:space-between;gap:8px;margin-top:10px;padding-top:8px;border-top:1px solid #FFFFFF0C;color:#D8C6B5;font-size:9px}.op-card-actions{display:flex;gap:5px;margin-top:8px}.op-card-actions select{width:100%;height:29px;border:1px solid #49382B;border-radius:7px;background:#100C09;color:#E7D7C8;font-size:9px;padding:0 5px}
      .op-table-wrap{overflow:auto;border:1px solid #362B24;border-radius:12px}.op-table{width:100%;border-collapse:collapse;min-width:780px;background:#17110E}.op-table th{text-align:left;padding:12px;color:#807368;font-size:9px;letter-spacing:.8px;background:#211912}.op-table td{padding:12px;border-top:1px solid #30251E;color:#D8C6B5;font-size:11px}.op-table td button{border:0;background:none;color:#FFB16F;cursor:pointer;font-weight:750}
      .op-agenda{display:grid;gap:8px}.op-task{display:flex;align-items:center;gap:12px;padding:13px;border:1px solid #362B24;border-radius:11px;background:#17110E}.op-task-copy{min-width:0;flex:1}.op-task-copy b{display:block;font-size:11px}.op-task-copy small{display:block;margin-top:4px;color:#A79A8E;font-size:9px}.op-task button{border:1px solid #49382B;background:#211912;color:#FFB16F;border-radius:8px;padding:7px 9px;font-size:10px;cursor:pointer}
      .op-empty{padding:26px;text-align:center;border:1px dashed #49382B;border-radius:11px;color:#A79A8E;font-size:11px;line-height:1.6}
      .op-alert{padding:10px 12px;border-radius:9px;margin:0 0 10px;font-size:11px}.op-alert.error{background:#E04A3F14;border:1px solid #E04A3F55;color:#FFB2AB}.op-alert.success{background:#16D2A612;border:1px solid #16D2A644;color:#9BE8D2}
      .op-backdrop{position:fixed;inset:0;z-index:100;background:#050403D9;display:grid;place-items:center;padding:16px;overflow:auto}.op-modal{width:min(100%,680px);max-height:min(92dvh,900px);overflow:auto;border:1px solid #604329;border-radius:17px;background:#1A1411;padding:22px;box-shadow:0 25px 80px #000B}.op-modal-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;margin-bottom:15px}.op-modal h3{font:800 22px "Bricolage Grotesque",sans-serif;margin:5px 0}.op-modal-head p{margin:0;color:#A79A8E;font-size:10px}.op-icon-button{border:0;background:#FFFFFF0A;color:#D7C8B8;width:32px;height:32px;font-size:19px}
      .op-form-grid{display:grid;grid-template-columns:1fr 1fr;gap:11px}.op-field{display:grid;gap:6px;min-width:0}.op-field.full{grid-column:1/-1}.op-field label{font-size:10px;color:#D8C9BA;font-weight:750}.op-field input,.op-field select,.op-field textarea{width:100%;min-width:0;border:1px solid #49382B;border-radius:8px;background:#100C09;color:#FBF6EF;padding:10px;font-size:11px}.op-field textarea{min-height:75px;resize:vertical}.op-modal-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}
      .op-detail{position:fixed;inset:0;z-index:90;background:#050403A8;display:flex;justify-content:flex-end}.op-detail-panel{width:min(100%,520px);height:100%;overflow:auto;background:#17110E;border-left:1px solid #49382B;padding:22px;box-shadow:-20px 0 70px #0008}.op-detail-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}.op-detail-head h3{font:800 23px "Bricolage Grotesque",sans-serif;margin:5px 0}.op-detail-head p{font-size:10px;color:#A79A8E;margin:0}.op-detail-tabs{display:flex;gap:6px;border-bottom:1px solid #362B24;margin:16px 0}.op-detail-tabs button{border:0;background:transparent;color:#A79A8E;padding:10px;font-size:10px;cursor:pointer}.op-detail-tabs button.active{color:#FFB16F;border-bottom:2px solid #FF7A18}.op-detail-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.op-detail-item{padding:10px;border:1px solid #362B24;border-radius:9px;background:#100C09;min-width:0}.op-detail-item small{display:block;color:#887B70;font-size:8px}.op-detail-item b{display:block;margin-top:5px;color:#E8DCCE;font-size:10px;overflow-wrap:anywhere}.op-inline-form{display:grid;gap:8px;padding:12px;border:1px solid #362B24;border-radius:10px;margin-top:12px}.op-inline-form h4{margin:0;font-size:11px}.op-inline-form input,.op-inline-form select,.op-inline-form textarea{width:100%;border:1px solid #49382B;border-radius:8px;background:#100C09;color:#FBF6EF;padding:9px;font-size:10px}.op-history{display:grid;gap:8px}.op-history-item{padding:11px;border:1px solid #362B24;border-radius:9px;background:#100C09}.op-history-item b{font-size:10px}.op-history-item small{display:block;color:#A79A8E;font-size:9px;margin-top:4px}.op-history-item p{font-size:10px;color:#D8C6B5;line-height:1.5;margin:7px 0 0;white-space:pre-wrap}
      @media(max-width:900px){.op-board{grid-template-columns:repeat(6, minmax(205px,1fr))}.op-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
      @media(max-width:700px){.op-hero{align-items:stretch;flex-direction:column}.op-hero>.op-primary{width:100%}.op-toolbar{align-items:stretch}.op-tabs{width:100%;display:grid;grid-template-columns:repeat(4,1fr)}.op-tab{padding:9px 4px;font-size:10px}.op-search,.op-select{width:100%;flex:1 1 100%}.op-board{grid-template-columns:repeat(6,minmax(235px,82vw));margin-right:-14px;padding-right:14px}.op-form-grid{grid-template-columns:1fr}.op-field.full{grid-column:auto}.op-modal{padding:17px}.op-detail-panel{padding:17px}.op-detail-grid{grid-template-columns:1fr 1fr}}
    `}</style>

    <div className="op-hero"><div><span className="op-kicker">AXON · INTELIGÊNCIA COMERCIAL</span><h2>Central Comercial</h2><p>Seu espaço privado de prospecção, relacionamento e conversão. Visível somente na conta proprietária.</p></div><button className="op-primary" onClick={startCreate}>＋ Cadastrar lead</button></div>
    {error&&<div className="op-alert error">{error}</div>}{notice&&<div className="op-alert success">{notice}</div>}
    <div className="op-stats">
      <div className="op-stat"><span>LEADS NA BASE</span><strong>{leads.length}</strong><small>Todos os registros comerciais</small></div>
      <div className="op-stat"><span>EM NEGOCIAÇÃO</span><strong>{activeLeads.length}</strong><small>{money(totalPipeline)} em potencial estimado</small></div>
      <div className="op-stat"><span>FOLLOW-UPS PENDENTES</span><strong>{openTasks.length}</strong><small>{overdueTasks.length} atrasados · {dueToday.length} para hoje</small></div>
      <div className="op-stat"><span>LEADS PRIORITÁRIOS</span><strong>{hotLeads.length}</strong><small>Classificados como alta temperatura</small></div>
    </div>
    <div className="op-toolbar">
      <div className="op-tabs"><button className={view==="intelligence"?"op-tab active":"op-tab"} onClick={()=>setView("intelligence")}>AXON PROSPECT</button><button className={view==="pipeline"?"op-tab active":"op-tab"} onClick={()=>setView("pipeline")}>Pipeline</button><button className={view==="leads"?"op-tab active":"op-tab"} onClick={()=>setView("leads")}>Todos os leads</button><button className={view==="agenda"?"op-tab active":"op-tab"} onClick={()=>setView("agenda")}>Agenda <span>{openTasks.length}</span></button><button className={view==="research"?"op-tab active":"op-tab"} onClick={()=>setView("research")}>Buscar leads</button><button className={view==="import"?"op-tab active":"op-tab"} onClick={()=>setView("import")}>Importar arquivo</button></div>
      <input className="op-search" placeholder="Buscar empresa, contato, cidade..." value={query} onChange={e=>setQuery(e.target.value)}/>
      <select className="op-select" value={stageFilter} onChange={e=>setStageFilter(e.target.value)}><option value="all">Todas as etapas</option>{stages.map(([v,l])=><option key={v} value={v}>{l}</option>)}{terminalStages.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
      <select className="op-select" value={sourceFilter} onChange={e=>setSourceFilter(e.target.value)}><option value="all">Todas as origens</option><option value="manual">Manual</option><option value="google_places">Google Maps</option><option value="openstreetmap">Pesquisa aberta</option><option value="instagram">Instagram</option><option value="linkedin">LinkedIn</option><option value="referral">Indicação</option><option value="agent_import">Agente de prospecção</option><option value="other">Outros</option></select>
    </div>
    {view==="intelligence"?<OwnerProspectIntelligence/>:view==="research"?<OwnerLeadResearch agencyId={agencyId} userId={userId} onImported={load}/>:view==="import"?<OwnerProspectImport agencyId={agencyId} leads={leads} onImported={load}/>:loading?<div className="op-empty">Carregando sua base comercial com segurança…</div>:view==="pipeline"?(
      <div className="op-board">{stages.map(([stage,label])=>{const items=filtered.filter(l=>normalizeStage(l.status)===stage && !["won","lost"].includes(l.status));return <section className="op-column" key={stage}><div className="op-column-head"><b>{label}</b><span>{items.length}</span></div><div className="op-column-body">{items.length===0?<div className="op-empty">Nenhum lead</div>:items.map(lead=><div className="op-lead-card" key={lead.id}><button style={{all:"unset",display:"block",width:"100%",cursor:"pointer"}} onClick={()=>{setSelected(lead);setDetailTab("overview");}}><div className="op-lead-top"><b>{lead.company_name}</b><span className={"op-temp "+lead.temperature}>{lead.temperature==="hot"?"Quente":lead.temperature==="warm"?"Morno":"Frio"}</span></div><small>{[lead.segment,lead.city,lead.state].filter(Boolean).join(" · ")||"Segmento não informado"}</small><div className="op-lead-meta"><span>{lead.contact_name||"Sem contato"}</span><b>{money(lead.estimated_value)}</b></div></button><div className="op-card-actions"><select aria-label={"Mover "+lead.company_name+" de etapa"} value={lead.status} onChange={e=>void changeStage(lead,e.target.value)}>{stages.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></div></div>)}</div></section>})}</div>
    ):view==="leads"?(
      <div className="op-table-wrap"><table className="op-table"><thead><tr><th>EMPRESA</th><th>CNPJ</th><th>CONTATO</th><th>SEGMENTO / CIDADE</th><th>ETAPA</th><th>TEMPERATURA</th><th>PRÓXIMA AÇÃO</th></tr></thead><tbody>{filtered.map(l=><tr key={l.id}><td><button onClick={()=>{setSelected(l);setDetailTab("overview");}}>{l.company_name}</button></td><td>{l.cnpj||"—"}</td><td>{l.contact_name||l.phone||"—"}</td><td>{[l.segment,l.city].filter(Boolean).join(" · ")||"—"}</td><td>{stageName(l.status)}</td><td>{l.temperature}</td><td>{l.next_follow_up_at?dateTime(l.next_follow_up_at):"Definir"}</td></tr>)}</tbody></table>{filtered.length===0&&<div className="op-empty">Nenhum lead encontrado. Ajuste os filtros ou cadastre um novo.</div>}</div>
    ):(
      <div className="op-agenda">{openTasks.length===0?<div className="op-empty">Sua agenda está em dia. Cadastre follow-ups dentro do lead para organizar os próximos contatos.</div>:openTasks.map(task=>{const lead=leads.find(l=>l.id===task.lead_id);return <div className="op-task" key={task.id}><div className="op-task-copy"><b>{task.title}</b><small>{lead?.company_name||"Tarefa geral"} · {dateTime(task.due_at)} · {task.priority==="high"?"Prioridade alta":task.priority==="low"?"Prioridade baixa":"Prioridade normal"}</small></div><button onClick={()=>void completeTask(task)}>Concluir</button>{lead&&<button onClick={()=>setSelected(lead)}>Abrir lead</button>}</div>})}</div>
    )}

    {modal&&<div className="op-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setModal(false)}}><section className="op-modal" role="dialog" aria-modal="true"><div className="op-modal-head"><div><span className="op-kicker">{selected?"ATUALIZAÇÃO COMERCIAL":"NOVO REGISTRO"}</span><h3>{selected?"Editar lead":"Cadastrar novo lead"}</h3><p>Informações internas da prospecção da Axon.</p></div><button className="op-icon-button" onClick={()=>setModal(false)}>×</button></div><form onSubmit={saveLead}><div className="op-form-grid">
      <div className="op-field full"><label>Nome da empresa *</label><input required maxLength={180} value={form.company_name} onChange={e=>setForm({...form,company_name:e.target.value})}/></div>
      <div className="op-field"><label>CNPJ</label><input maxLength={18} placeholder="00.000.000/0000-00" value={form.cnpj} onChange={e=>setForm({...form,cnpj:e.target.value.toUpperCase()})}/></div>
      <div className="op-field"><label>Nome do contato</label><input value={form.contact_name} onChange={e=>setForm({...form,contact_name:e.target.value})}/></div><div className="op-field"><label>Segmento</label><input value={form.segment} onChange={e=>setForm({...form,segment:e.target.value})} placeholder="Clínica, restaurante..."/></div>
      <div className="op-field"><label>Telefone</label><input value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})}/></div><div className="op-field"><label>WhatsApp</label><input value={form.whatsapp} onChange={e=>setForm({...form,whatsapp:e.target.value})}/></div>
      <div className="op-field"><label>E-mail</label><input type="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})}/></div><div className="op-field"><label>Instagram</label><input value={form.instagram} onChange={e=>setForm({...form,instagram:e.target.value})} placeholder="@empresa"/></div>
      <div className="op-field"><label>Site</label><input value={form.website} onChange={e=>setForm({...form,website:e.target.value})} placeholder="https://"/></div><div className="op-field"><label>Cidade</label><input value={form.city} onChange={e=>setForm({...form,city:e.target.value})}/></div>
      <div className="op-field"><label>Estado</label><input maxLength={2} value={form.state} onChange={e=>setForm({...form,state:e.target.value.toUpperCase()})}/></div>
      <div className="op-field"><label>Origem</label><select value={form.source} onChange={e=>setForm({...form,source:e.target.value})}><option value="manual">Cadastro manual</option><option value="google_places">Google Maps</option><option value="instagram">Instagram</option><option value="linkedin">LinkedIn</option><option value="referral">Indicação</option><option value="other">Outros</option></select></div>
      <div className="op-field"><label>Etapa</label><select value={form.status} onChange={e=>setForm({...form,status:e.target.value})}>{stages.map(([v,l])=><option key={v} value={v}>{l}</option>)}{terminalStages.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></div>
      <div className="op-field"><label>Temperatura</label><select value={form.temperature} onChange={e=>setForm({...form,temperature:e.target.value})}><option value="cold">Frio</option><option value="warm">Morno</option><option value="hot">Quente</option></select></div>
      <div className="op-field"><label>Potencial estimado (R$)</label><input type="number" min="0" step="0.01" value={form.estimated_value} onChange={e=>setForm({...form,estimated_value:e.target.value})}/></div>
      <div className="op-field"><label>Próximo follow-up</label><input type="datetime-local" value={form.next_follow_up_at} onChange={e=>setForm({...form,next_follow_up_at:e.target.value})}/></div>
      <div className="op-field full"><label>Serviço de interesse</label><input value={form.service_interest} onChange={e=>setForm({...form,service_interest:e.target.value})} placeholder="Tráfego pago, gestão de marketing..."/></div>
      <div className="op-field full"><label>Observações</label><textarea value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})}/></div>
    </div><div className="op-modal-actions"><button type="button" className="op-secondary" onClick={()=>setModal(false)}>Cancelar</button><button className="op-primary" disabled={busy}>{busy?"Salvando…":selected?"Salvar alterações":"Cadastrar lead"}</button></div></form></section></div>}

    {selected&&!modal&&<div className="op-detail" onMouseDown={e=>{if(e.target===e.currentTarget)setSelected(null)}}><aside className="op-detail-panel"><div className="op-detail-head"><div><span className="op-kicker">FICHA COMERCIAL</span><h3>{selected.company_name}</h3><p>{[selected.segment,selected.city,selected.state].filter(Boolean).join(" · ")}</p></div><button className="op-icon-button" onClick={()=>setSelected(null)}>×</button></div><div className="op-detail-tabs"><button className={detailTab==="overview"?"active":""} onClick={()=>setDetailTab("overview")}>Dados e ações</button><button className={detailTab==="history"?"active":""} onClick={()=>setDetailTab("history")}>Histórico ({selectedActivities.length})</button></div>
      {detailTab==="overview"?<><div className="op-detail-grid">{[["Contato",selected.contact_name],["Telefone",selected.phone],["WhatsApp",selected.whatsapp],["E-mail",selected.email],["Instagram",selected.instagram],["Site",selected.website],["Etapa",stageName(selected.status)],["Temperatura",selected.temperature],["Potencial",money(selected.estimated_value)],["Último contato",selected.last_contact_at?dateTime(selected.last_contact_at):"Ainda não contatado"]].map(([k,v])=><div className="op-detail-item" key={k}><small>{k}</small><b>{v||"—"}</b></div>)}</div>
      <div className="op-inline-form"><h4>Dados cadastrais e quadro societário</h4>
        <div className="op-detail-grid">{[["CNPJ",selected.cnpj],["Razão social",selected.legal_name],["Situação cadastral",selected.registration_status],["Natureza jurídica",selected.legal_nature],["Porte",selected.company_size],["Abertura",selected.opened_at?dateOnly(selected.opened_at):null],["CNAE principal",selected.main_cnae],["Atividade principal",selected.main_cnae_description],["Capital social",selected.capital_social==null?null:money(selected.capital_social)],["Fonte cadastral",selected.registry_source],["Consulta realizada",selected.registry_checked_at?dateTime(selected.registry_checked_at):null]].map(([k,v])=><div className="op-detail-item" key={k}><small>{k}</small><b>{v||"—"}</b></div>)}</div>
        <div className="op-history">{companyContacts.filter(contact=>contact.lead_id===selected.id).length===0?<div className="op-empty">Nenhum sócio ou administrador vinculado. A empresa pode ser enriquecida pela aba Buscar leads.</div>:companyContacts.filter(contact=>contact.lead_id===selected.id).map(contact=><article className="op-history-item" key={contact.id}><b>{contact.full_name}{contact.is_primary?" · Contato principal":""}</b><small>{[contact.qualification,contact.member_type,contact.entry_date? "Entrada: "+dateOnly(contact.entry_date):null].filter(Boolean).join(" · ")||"Qualificação não informada"}</small></article>)}</div>
      </div>
      <div className="op-inline-form"><h4>Registrar interação</h4><form onSubmit={addActivity}><select value={activityForm.activity_type} onChange={e=>setActivityForm({...activityForm,activity_type:e.target.value})}><option value="whatsapp">WhatsApp</option><option value="call">Ligação</option><option value="email">E-mail</option><option value="instagram">Instagram</option><option value="meeting">Reunião</option><option value="note">Anotação</option><option value="other">Outro</option></select><input placeholder="Resultado (ex.: respondeu, sem retorno...)" value={activityForm.outcome} onChange={e=>setActivityForm({...activityForm,outcome:e.target.value})}/><textarea placeholder="Detalhes da interação" value={activityForm.notes} onChange={e=>setActivityForm({...activityForm,notes:e.target.value})}/><button className="op-primary" disabled={busy}>Salvar interação</button></form></div>
      <div className="op-inline-form"><h4>Agendar follow-up</h4><form onSubmit={addTask}><input required placeholder="O que precisa ser feito?" value={taskForm.title} onChange={e=>setTaskForm({...taskForm,title:e.target.value})}/><input required type="datetime-local" value={taskForm.due_at} onChange={e=>setTaskForm({...taskForm,due_at:e.target.value})}/><select value={taskForm.priority} onChange={e=>setTaskForm({...taskForm,priority:e.target.value})}><option value="normal">Prioridade normal</option><option value="high">Prioridade alta</option><option value="low">Prioridade baixa</option></select><button className="op-primary" disabled={busy}>Adicionar à agenda</button></form></div>
      <div className="op-inline-form"><h4>Resultado comercial</h4><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="op-secondary" onClick={()=>void changeStage(selected,"won")}>Marcar como fechado</button><button className="op-secondary" onClick={()=>void changeStage(selected,"lost")}>Marcar como perdido</button></div></div>
      <div className="op-inline-form"><h4>Atalhos</h4><div style={{display:"flex",gap:8,flexWrap:"wrap"}}>{selected.whatsapp&&<a className="op-secondary" style={{padding:"10px",textDecoration:"none"}} href={"https://wa.me/"+selected.whatsapp.replace(/\D/g,"")} target="_blank" rel="noreferrer">Abrir WhatsApp ↗</a>}{selected.instagram&&<a className="op-secondary" style={{padding:"10px",textDecoration:"none"}} href={"https://www.instagram.com/"+selected.instagram.replace(/^@/,"")} target="_blank" rel="noreferrer">Instagram ↗</a>}<button className="op-secondary" onClick={()=>editLead(selected)}>Editar lead</button><button className="op-secondary" onClick={()=>void deleteLead(selected)}>Excluir lead</button></div></div>
      </>:<div className="op-history">{selectedActivities.length===0&&<div className="op-empty">Nenhuma interação registrada.</div>}{selectedActivities.map(a=><article className="op-history-item" key={a.id}><b>{({whatsapp:"WhatsApp",call:"Ligação",email:"E-mail",instagram:"Instagram",meeting:"Reunião",note:"Anotação",stage_change:"Mudança de etapa",other:"Outra atividade"} as Record<string,string>)[a.activity_type]||a.activity_type}</b><small>{dateTime(a.occurred_at)} · {a.outcome||"Sem resultado informado"}</small>{a.notes&&<p>{a.notes}</p>}</article>)}<h4>Próximas tarefas</h4>{selectedTasks.filter(t=>!t.completed_at).map(t=><article className="op-history-item" key={t.id}><b>{t.title}</b><small>{dateTime(t.due_at)}</small></article>)}</div>}
    </aside></div>}
  </div>;
}

"use client";

import { ChangeEvent, useCallback, useEffect, useMemo, useState } from "react";
import { criarCliente } from "@/lib/supabase/client";

type LeadMatch = {
  id: string; company_name: string; cnpj: string | null; phone: string | null;
  whatsapp: string | null; website: string | null; city: string | null;
};
type ImportRecord = {
  company_name: string; trade_name: string; legal_name: string; cnpj: string;
  contact_name: string; contact_role: string; phone: string; whatsapp: string;
  email: string; website: string; instagram: string; address: string; city: string;
  state: string; segment: string; source_urls: string;
  verification_status: "confirmed" | "needs_review" | "not_found";
  evidence_notes: string; researched_at: string; prospecting_notes: string;
  recommended_first_touch: string; registration_status: string; legal_nature: string;
  company_size: string; main_cnae: string; main_cnae_description: string;
  capital_social: string; opened_at: string; registry_source: string; registry_checked_at: string;
};
type Preview = { index: number; data: ImportRecord; errors: string[]; duplicate: string };
type Batch = {
  id: string; file_name: string; storage_path: string; total_rows: number;
  imported_rows: number; duplicate_rows: number; rejected_rows: number;
  excluded_rows: number; status: string; created_at: string;
};

const BUCKET = "axon-prospect-imports";
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 200;
const FIELDS: (keyof ImportRecord)[] = [
  "company_name","trade_name","legal_name","cnpj","contact_name","contact_role",
  "phone","whatsapp","email","website","instagram","address","city","state",
  "segment","source_urls","verification_status","evidence_notes","researched_at",
  "prospecting_notes","recommended_first_touch","registration_status","legal_nature",
  "company_size","main_cnae","main_cnae_description","capital_social","opened_at",
  "registry_source","registry_checked_at"
];
const ALIASES: Record<keyof ImportRecord, string[]> = {
  company_name:["company_name","empresa","nome da empresa","nome comercial","business name"],
  trade_name:["trade_name","nome fantasia","fantasia"],
  legal_name:["legal_name","razao social","razão social","nome empresarial"],
  cnpj:["cnpj","documento"],
  contact_name:["contact_name","nome do contato","contato","responsavel","responsável","decisor"],
  contact_role:["contact_role","cargo do contato","cargo","funcao","função"],
  phone:["phone","telefone","telefone comercial","fone"],
  whatsapp:["whatsapp","whats","celular comercial"],
  email:["email","e-mail","correio eletronico","correio eletrônico"],
  website:["website","site","site oficial","url"],
  instagram:["instagram","perfil instagram"],
  address:["address","endereco","endereço","logradouro"],
  city:["city","cidade","municipio","município"],
  state:["state","uf","estado"],
  segment:["segment","segmento","nicho","categoria"],
  source_urls:["source_urls","fontes","urls das fontes","links das fontes","links de origem"],
  verification_status:["verification_status","status de verificacao","status de verificação","verificacao","verificação"],
  evidence_notes:["evidence_notes","evidencias","evidências","comprovacao","comprovação"],
  researched_at:["researched_at","data da pesquisa","pesquisado em"],
  prospecting_notes:["prospecting_notes","observacoes comerciais","observações comerciais","oportunidade"],
  recommended_first_touch:["recommended_first_touch","primeira abordagem sugerida","mensagem inicial sugerida","abordagem"],
  registration_status:["registration_status","situacao cadastral","situação cadastral"],
  legal_nature:["legal_nature","natureza juridica","natureza jurídica"],
  company_size:["company_size","porte da empresa","porte"],
  main_cnae:["main_cnae","cnae principal","cnae"],
  main_cnae_description:["main_cnae_description","descricao cnae","descrição cnae"],
  capital_social:["capital_social","capital social"],
  opened_at:["opened_at","data de abertura","abertura"],
  registry_source:["registry_source","fonte cadastral","fonte do cnpj"],
  registry_checked_at:["registry_checked_at","consulta cadastral em","data consulta cnpj"]
};

function header(value: string) {
  return value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"")
    .replace(/[^a-z0-9]+/g,"_").replace(/^_|_$/g,"");
}
function detectDelimiter(line: string) {
  const options = [";",",","\t"];
  let chosen = ";";
  let best = -1;
  for (const delimiter of options) {
    let quoted = false;
    let count = 0;
    for (let i=0;i<line.length;i++) {
      if (line[i] === '"') {
        if (quoted && line[i+1] === '"') i++;
        else quoted = !quoted;
      } else if (line[i] === delimiter && !quoted) count++;
    }
    if (count > best) { best = count; chosen = delimiter; }
  }
  return chosen;
}
function parseCsv(text: string) {
  const delimiter = detectDelimiter((text.split(/\r?\n/,1)[0] || ""));
  const matrix: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  for (let i=0;i<text.length;i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i+1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (ch === delimiter && !quoted) {
      row.push(value); value = "";
    } else if ((ch === "\n" || ch === "\r") && !quoted) {
      if (ch === "\r" && text[i+1] === "\n") i++;
      row.push(value);
      if (row.some(cell => cell.trim())) matrix.push(row);
      row = []; value = "";
    } else value += ch;
  }
  row.push(value);
  if (row.some(cell => cell.trim())) matrix.push(row);
  return matrix;
}
function mapValues(input: Record<string, unknown>) {
  const output: Record<string,string> = {};
  Object.entries(input).forEach(([key,value]) => {
    const normalized = header(key);
    const field = FIELDS.find(name => ALIASES[name].some(alias => header(alias) === normalized));
    if (field) output[field] = Array.isArray(value) ? value.join(" | ") : String(value ?? "");
  });
  return output;
}
function money(value: string) {
  const cleaned = value.trim().replace(/[R$\s]/g,"");
  if (!cleaned) return "";
  const normalized = cleaned.includes(",") ? cleaned.replace(/\./g,"").replace(",",".") : cleaned;
  const number = Number(normalized);
  return Number.isFinite(number) && number >= 0 ? String(number) : "";
}
// O banco recebe timestamptz. Quando a origem informa apenas AAAA-MM,
 // preservamos o mês usando o primeiro dia às 00:00 UTC.
function normalizeTimestamp(value: string): string {
  const raw = value.trim();
  if (!raw) return "";

  const monthOnly = raw.match(/^(\\d{4})-(\\d{2})$/);
  if (monthOnly) {
    const month = Number(monthOnly[2]);
    if (month < 1 || month > 12) return raw;
    return `${monthOnly[1]}-${monthOnly[2]}-01T00:00:00.000Z`;
  }

  if (/^\\d{4}-\\d{2}-\\d{2}$/.test(raw)) {
    const parsed = Date.parse(raw + "T00:00:00.000Z");
    if (Number.isNaN(parsed) || new Date(parsed).toISOString().slice(0, 10) !== raw) return raw;
    return new Date(parsed).toISOString();
  }

  const parsed = Date.parse(raw);
  return Number.isNaN(parsed) ? raw : new Date(parsed).toISOString();
}

function status(value: string): ImportRecord["verification_status"] {
  const normalized = header(value);
  if (["confirmed","confirmado","confirmada","verificado","verificada"].includes(normalized)) return "confirmed";
  if (["not_found","nao_encontrado","nao_localizado","nao_localizada"].includes(normalized)) return "not_found";
  return "needs_review";
}
function record(values: Record<string,string>): ImportRecord {
  return {
    company_name:(values.company_name || values.trade_name || values.legal_name || "").trim(),
    trade_name:(values.trade_name || "").trim(), legal_name:(values.legal_name || "").trim(),
    cnpj:(values.cnpj || "").replace(/[^a-z0-9]/gi,"").toUpperCase(),
    contact_name:(values.contact_name || "").trim(), contact_role:(values.contact_role || "").trim(),
    phone:(values.phone || "").trim(), whatsapp:(values.whatsapp || "").trim(),
    email:(values.email || "").trim(), website:(values.website || "").trim(),
    instagram:(values.instagram || "").trim(), address:(values.address || "").trim(),
    city:(values.city || "").trim(), state:(values.state || "").trim().toUpperCase().slice(0,2),
    segment:(values.segment || "").trim(), source_urls:(values.source_urls || "").trim().replace(/\s*\n+\s*/g," | "),
    verification_status:status(values.verification_status || ""),
    evidence_notes:(values.evidence_notes || "").trim(), researched_at:normalizeTimestamp(values.researched_at || ""),
    prospecting_notes:(values.prospecting_notes || "").trim(),
    recommended_first_touch:(values.recommended_first_touch || "").trim(),
    registration_status:(values.registration_status || "").trim(), legal_nature:(values.legal_nature || "").trim(),
    company_size:(values.company_size || "").trim(), main_cnae:(values.main_cnae || "").trim(),
    main_cnae_description:(values.main_cnae_description || "").trim(),
    capital_social:money(values.capital_social || ""), opened_at:(values.opened_at || "").trim(),
    registry_source:(values.registry_source || "").trim(), registry_checked_at:normalizeTimestamp(values.registry_checked_at || "")
  };
}
function parseFile(text: string, extension: string): ImportRecord[] {
  if (extension === "json") {
    const parsed = JSON.parse(text);
    const items = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.leads) ? parsed.leads : null;
    if (!items) throw new Error("O JSON precisa conter uma lista de empresas ou uma propriedade leads.");
    return items.map((item: Record<string,unknown>) => record(mapValues(item || {})));
  }
  const matrix = parseCsv(text.replace(/^\uFEFF/,""));
  if (matrix.length < 2) throw new Error("O arquivo precisa ter um cabeçalho e pelo menos uma empresa.");
  const columns = matrix[0].map(value => {
    const normalized = header(value);
    return FIELDS.find(field => ALIASES[field].some(alias => header(alias) === normalized)) || null;
  });
  if (!columns.some(field => field === "company_name" || field === "trade_name" || field === "legal_name")) {
    throw new Error("Não encontrei uma coluna de empresa. Use company_name, trade_name ou legal_name.");
  }
  return matrix.slice(1).map(cells => {
    const values: Record<string,string> = {};
    columns.forEach((field,index) => { if (field) values[field] = String(cells[index] || "").trim(); });
    return record(values);
  });
}
function digits(value: string | null) { return (value || "").replace(/\D/g,""); }
function normalized(value: string | null) {
  return (value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/g,"");
}
function domain(value: string | null) {
  if (!value) return "";
  try { return new URL(value.startsWith("http") ? value : "https://" + value).hostname.toLowerCase().replace(/^www\./,""); }
  catch { return ""; }
}
function cnpjValid(value: string) {
  const valueClean = value.replace(/[^a-z0-9]/gi,"").toUpperCase();
  if (!valueClean) return true;
  if (!/^[A-Z0-9]{12}[0-9]{2}$/.test(valueClean) || /^([A-Z0-9])\1{13}$/.test(valueClean)) return false;
  const calculate = (part: string, weights: number[]) => {
    const sum = part.split("").reduce((total,char,index) => total + (char.charCodeAt(0)-48)*weights[index],0);
    const rest = sum % 11;
    return rest < 2 ? 0 : 11-rest;
  };
  const first = calculate(valueClean.slice(0,12),[5,4,3,2,9,8,7,6,5,4,3,2]);
  const second = calculate(valueClean.slice(0,12)+first,[6,5,4,3,2,9,8,7,6,5,4,3,2]);
  return valueClean.endsWith(String(first)+String(second));
}
function duplicate(recordValue: ImportRecord, existing: LeadMatch[]) {
  const cnpj = recordValue.cnpj;
  const phones = [digits(recordValue.phone),digits(recordValue.whatsapp)].filter(Boolean);
  const website = domain(recordValue.website);
  const name = normalized(recordValue.company_name);
  const city = normalized(recordValue.city);
  const match = existing.find(lead => {
    if (cnpj && cnpj === (lead.cnpj || "").replace(/[^a-z0-9]/gi,"").toUpperCase()) return true;
    const known = [digits(lead.phone),digits(lead.whatsapp)].filter(Boolean);
    if (phones.some(phone => known.includes(phone))) return true;
    const currentDomain = domain(lead.website);
    if (website && currentDomain && website === currentDomain) return true;
    return !!(name && city && name === normalized(lead.company_name) && city === normalized(lead.city));
  });
  return match ? "Já existe na base: " + match.company_name : "";
}
function templateDownload() {
  const csv = "\uFEFF" + FIELDS.join(";") + "\r\n";
  const url = URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = "axon-prospecting-template.csv"; anchor.click();
  URL.revokeObjectURL(url);
}

export default function OwnerProspectImport({
  agencyId, leads, onImported
}: {
  agencyId: string; leads: LeadMatch[]; onImported: () => Promise<void>;
}) {
  const supabase = useMemo(() => criarCliente(), []);
  const [file,setFile] = useState<File|null>(null);
  const [rows,setRows] = useState<Preview[]>([]);
  const [selected,setSelected] = useState<number[]>([]);
  const [history,setHistory] = useState<Batch[]>([]);
  const [busy,setBusy] = useState(false);
  const [downloadBusy,setDownloadBusy] = useState("");
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");

  const loadHistory = useCallback(async () => {
    const result = await supabase.from("axon_internal_prospect_import_batches")
      .select("id,file_name,storage_path,total_rows,imported_rows,duplicate_rows,rejected_rows,excluded_rows,status,created_at")
      .eq("agency_id",agencyId).order("created_at",{ascending:false}).limit(8);
    if (!result.error) setHistory((result.data || []) as Batch[]);
  },[agencyId,supabase]);
  useEffect(() => { void loadHistory(); },[loadHistory]);

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0] || null;
    event.target.value = "";
    setFile(null); setRows([]); setSelected([]); setError(""); setNotice("");
    if (!picked) return;
    if (picked.size > MAX_BYTES) { setError("O arquivo ultrapassa o limite de 5 MB."); return; }
    const extension = picked.name.split(".").pop()?.toLowerCase() || "";
    if (!["csv","tsv","txt","json"].includes(extension)) {
      setError("Formato não suportado. Envie CSV, TSV ou JSON. No Excel, salve a planilha como CSV UTF-8.");
      return;
    }
    try {
      const parsed = parseFile(await picked.text(),extension);
      if (!parsed.length) throw new Error("Não encontrei empresas no arquivo.");
      if (parsed.length > MAX_ROWS) throw new Error("O limite é de 200 empresas por arquivo. Divida a planilha em lotes menores.");
      const encountered: ImportRecord[] = [];
      const preview = parsed.map((data,index) => {
        const errors: string[] = [];
        if (!data.company_name) errors.push("Nome da empresa obrigatório.");
        if (data.cnpj && !cnpjValid(data.cnpj)) errors.push("CNPJ inválido ou com dígitos verificadores incorretos.");
        if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) errors.push("E-mail inválido.");
        if (data.researched_at && Number.isNaN(Date.parse(data.researched_at))) errors.push("Data da pesquisa inválida.");
        if (data.opened_at && (!/^\d{4}-\d{2}-\d{2}$/.test(data.opened_at) || Number.isNaN(Date.parse(data.opened_at + "T00:00:00Z")))) errors.push("Data de abertura deve usar AAAA-MM-DD válido.");
        if (data.registry_checked_at && Number.isNaN(Date.parse(data.registry_checked_at))) errors.push("Data da consulta cadastral inválida.");
        let duplicateText = "";
        if (!errors.length) {
          duplicateText = duplicate(data,leads);
          if (!duplicateText) {
            const fileMatch = encountered.find(previous => {
              const row = duplicate(data,[{
                id:"file", company_name:previous.company_name, cnpj:previous.cnpj || null,
                phone:previous.phone || null, whatsapp:previous.whatsapp || null,
                website:previous.website || null, city:previous.city || null
              }]);
              return !!row;
            });
            if (fileMatch) duplicateText = "Repetido dentro do próprio arquivo.";
          }
          if (!duplicateText) encountered.push(data);
        }
        return {index,data,errors,duplicate:duplicateText};
      });
      setFile(picked); setRows(preview);
      setSelected(preview.filter(row => !row.errors.length && !row.duplicate).map(row => row.index));
      setNotice("Arquivo lido. Revise as linhas e confirme apenas os leads que deseja cadastrar.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível ler o arquivo.");
    }
  }
  function toggleAll() {
    const eligible = rows.filter(row => !row.errors.length && !row.duplicate).map(row => row.index);
    setSelected(selected.length === eligible.length ? [] : eligible);
  }
  function toggleRow(index: number) {
    setSelected(current => current.includes(index) ? current.filter(item=>item!==index) : [...current,index]);
  }
  async function importSelected() {
    if (!file || selected.length === 0 || busy) return;
    const batchId = crypto.randomUUID();
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-120) || "prospeccao.csv";
    const storagePath = agencyId + "/" + batchId + "/" + safeName;
    const chosen = rows.filter(row => selected.includes(row.index));
    const duplicateCount = rows.filter(row => !!row.duplicate).length;
    const rejectedCount = rows.filter(row => row.errors.length > 0).length;
    const excludedCount = rows.filter(row => !row.duplicate && !row.errors.length && !selected.includes(row.index)).length;
    setBusy(true); setError(""); setNotice("");
    const uploaded = await supabase.storage.from(BUCKET).upload(storagePath,file,{
      contentType:file.name.toLowerCase().endsWith(".json") ? "application/json" : "text/csv",
      upsert:false
    });
    if (uploaded.error) {
      setError("Não foi possível guardar o arquivo original: " + uploaded.error.message);
      setBusy(false); return;
    }
    const result = await supabase.rpc("axon_internal_prospect_import_batch",{
      p_batch_id:batchId, p_agency_id:agencyId, p_file_name:file.name,
      p_file_size_bytes:file.size, p_storage_path:storagePath,
      p_total_rows:rows.length, p_selected_rows:chosen.length,
      p_duplicate_rows:duplicateCount, p_rejected_rows:rejectedCount,
      p_excluded_rows:excludedCount,
      p_rows:chosen.map(row => Object.assign({},row.data,{researched_at:row.data.researched_at || new Date().toISOString()}))
    });
    if (result.error) {
      await supabase.storage.from(BUCKET).remove([storagePath]);
      setError("A importação não foi concluída. " + result.error.message);
      setBusy(false); return;
    }
    const response = result.data as {imported_count?:number;duplicate_count?:number;rejected_count?:number};
    setNotice("Concluído: " + (response.imported_count || 0) + " leads importados, " +
      (response.duplicate_count || 0) + " duplicados e " + (response.rejected_count || 0) +
      " linhas rejeitadas. O arquivo original foi salvo no histórico.");
    setFile(null); setRows([]); setSelected([]);
    await Promise.all([loadHistory(),onImported()]);
    setBusy(false);
  }
  async function downloadOriginal(batch: Batch) {
    setDownloadBusy(batch.id);
    const result = await supabase.storage.from(BUCKET).createSignedUrl(batch.storage_path,60);
    if (result.error || !result.data?.signedUrl) setError("Não foi possível gerar o link seguro do arquivo.");
    else window.open(result.data.signedUrl,"_blank","noopener,noreferrer");
    setDownloadBusy("");
  }

  const eligible = rows.filter(row=>!row.errors.length&&!row.duplicate).length;
  const duplicates = rows.filter(row=>!!row.duplicate).length;
  const invalid = rows.filter(row=>row.errors.length>0).length;

  return <section className="opi">
    <style jsx>{".opi{color:#FBF6EF;min-width:0}.opi-card{background:#17110E;border:1px solid #362B24;border-radius:12px;padding:14px;margin:10px 0}.opi-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap}.opi-title{font:800 20px 'Bricolage Grotesque',Inter,sans-serif;margin:5px 0}.opi-copy{font-size:11px;color:#A79A8E;line-height:1.6;margin:0;max-width:700px}.opi-btn{border:1px solid #49382B;background:#211912;color:#E8DCCE;border-radius:9px;padding:10px 13px;font-size:10px;font-weight:800;cursor:pointer}.opi-btn.primary{background:#FF7A18;color:#1B1008;border-color:#FF9A4E}.opi-btn:disabled{opacity:.45;cursor:not-allowed}.opi-pick{display:inline-flex;align-items:center;gap:8px;border:1px dashed #8A5935;background:#FF7A180D;color:#FFC18B;border-radius:9px;padding:11px 14px;font-size:10px;font-weight:800;cursor:pointer}.opi-pick input{display:none}.opi-meta{font-size:9px;color:#887B70;margin-top:6px}.opi-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-top:12px}.opi-stat{background:#100C09;border:1px solid #362B24;border-radius:9px;padding:10px}.opi-stat small{display:block;color:#A79A8E;font-size:8px;font-weight:800}.opi-stat b{display:block;font-size:21px;margin-top:5px}.opi-table-wrap{overflow:auto;border:1px solid #362B24;border-radius:9px;margin-top:10px}.opi-table{width:100%;min-width:760px;border-collapse:collapse}.opi-table th{background:#211912;color:#887B70;text-align:left;padding:9px;font-size:8px}.opi-table td{border-top:1px solid #30251E;padding:9px;color:#D8C6B5;font-size:9px;vertical-align:top}.opi-table td strong{display:block;color:#FBF6EF;font-size:10px}.opi-table td small{display:block;color:#A79A8E;margin-top:3px}.opi-bad{background:#E04A3F0C}.opi-dup{background:#FFB16F08}.opi-status{display:inline-block;border-radius:20px;padding:4px 7px;background:#FFFFFF0D;font-size:8px}.opi-status.ok{color:#9BE8D2;background:#16D2A615}.opi-status.warn{color:#FFC18B;background:#FF9A4E18}.opi-status.error{color:#FFB2AB;background:#E04A3F18}.opi-history{display:grid;gap:7px}.opi-history-row{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:10px;border:1px solid #362B24;border-radius:9px;background:#100C09}.opi-history-row strong{display:block;font-size:10px;overflow-wrap:anywhere}.opi-history-row small{display:block;color:#887B70;font-size:8px;margin-top:4px}.opi-alert{padding:10px 12px;border-radius:9px;margin:10px 0;font-size:10px}.opi-alert.error{color:#FFB2AB;background:#E04A3F14;border:1px solid #E04A3F55}.opi-alert.success{color:#9BE8D2;background:#16D2A612;border:1px solid #16D2A644}@media(max-width:700px){.opi-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.opi-pick{width:100%;justify-content:center}}"}
    </style>
    <div className="opi-card opi-head">
      <div><span style={{fontSize:9,letterSpacing:1.5,fontWeight:850,color:"#FF9A4E"}}>AXON · PROSPECT INTELLIGENCE</span><h3 className="opi-title">Importar prospecções</h3><p className="opi-copy">Envie o arquivo do Agente de Prospecção Axon. A prévia valida os dados e aponta duplicados antes de adicionar qualquer empresa ao pipeline.</p><div className="opi-meta">CSV UTF-8, TSV ou JSON · até 200 empresas e 5 MB por lote. Planilhas Excel devem ser salvas como CSV UTF-8.</div></div>
      <button className="opi-btn" type="button" onClick={templateDownload}>Baixar modelo CSV</button>
    </div>
    {error && <div className="opi-alert error">{error}</div>}
    {notice && <div className="opi-alert success">{notice}</div>}
    <div className="opi-card opi-head">
      <div><strong style={{fontSize:11}}>Arquivo de prospecção</strong><p className="opi-copy">O arquivo original será guardado em armazenamento privado da sua agência e poderá ser recuperado pelo histórico.</p></div>
      <label className="opi-pick">＋ Selecionar arquivo<input type="file" accept=".csv,.tsv,.txt,.json,text/csv,text/tab-separated-values,application/json" onChange={readFile} disabled={busy}/></label>
    </div>
    {file && <div className="opi-card">
      <div className="opi-head"><div><strong style={{fontSize:11}}>{file.name}</strong><div className="opi-meta">{(file.size/1024).toFixed(1)} KB · {rows.length} registros encontrados</div></div><button className="opi-btn" type="button" onClick={()=>{setFile(null);setRows([]);setSelected([]);}}>Remover arquivo</button></div>
      <div className="opi-stats">
        <div className="opi-stat"><small>LINHAS LIDAS</small><b>{rows.length}</b></div>
        <div className="opi-stat"><small>ELEGÍVEIS</small><b>{eligible}</b></div>
        <div className="opi-stat"><small>DUPLICADAS</small><b>{duplicates}</b></div>
        <div className="opi-stat"><small>COM ERROS</small><b>{invalid}</b></div>
      </div>
      <div className="opi-head" style={{marginTop:14,alignItems:"center"}}><div><strong style={{fontSize:11}}>Prévia de importação</strong><div className="opi-meta">{selected.length} selecionadas · duplicadas e linhas inválidas ficam desmarcadas.</div></div><button className="opi-btn" type="button" onClick={toggleAll}>{selected.length===eligible?"Desmarcar todas":"Selecionar elegíveis"}</button></div>
      <div className="opi-table-wrap"><table className="opi-table"><thead><tr><th></th><th>EMPRESA / CNPJ</th><th>CIDADE / SEGMENTO</th><th>CONTATO</th><th>VERIFICAÇÃO</th><th>VALIDAÇÃO</th></tr></thead><tbody>
        {rows.slice(0,50).map(row=><tr key={row.index} className={row.errors.length?"opi-bad":row.duplicate?"opi-dup":""}>
          <td><input type="checkbox" checked={selected.includes(row.index)} disabled={busy||!!row.errors.length||!!row.duplicate} onChange={()=>toggleRow(row.index)} aria-label={"Selecionar "+row.data.company_name}/></td>
          <td><strong>{row.data.company_name||"Empresa sem nome"}</strong><small>{row.data.cnpj||"CNPJ não informado"}</small></td>
          <td>{[row.data.city,row.data.state,row.data.segment].filter(Boolean).join(" · ")||"—"}</td>
          <td>{row.data.contact_name||"Sem contato"}<small>{row.data.whatsapp||row.data.phone||row.data.email||""}</small></td>
          <td><span className={"opi-status "+(row.data.verification_status==="confirmed"?"ok":row.data.verification_status==="not_found"?"error":"warn")}>{row.data.verification_status==="confirmed"?"Confirmada":row.data.verification_status==="not_found"?"Não localizada":"Revisar"}</span></td>
          <td>{row.errors.length?<span className="opi-status error">{row.errors.join(" ")}</span>:row.duplicate?<span className="opi-status warn">{row.duplicate}</span>:<span className="opi-status ok">Elegível</span>}</td>
        </tr>)}
      </tbody></table></div>
      {rows.length>50 && <div className="opi-meta">Exibindo as primeiras 50 linhas; todas foram validadas.</div>}
      <div style={{display:"flex",justifyContent:"flex-end",marginTop:12}}><button className="opi-btn primary" type="button" disabled={busy||selected.length===0} onClick={()=>void importSelected()}>{busy?"Importando...":"Importar "+selected.length+" selecionadas"}</button></div>
    </div>}
    <div className="opi-card">
      <div style={{marginBottom:10}}><strong style={{fontSize:11}}>Histórico de importações</strong><div className="opi-meta">Últimos 8 lotes concluídos.</div></div>
      {!history.length?<div className="opi-meta">Nenhuma importação registrada.</div>:<div className="opi-history">{history.map(batch=><div className="opi-history-row" key={batch.id}><div><strong>{batch.file_name}</strong><small>{new Date(batch.created_at).toLocaleString("pt-BR")} · {batch.imported_rows}/{batch.total_rows} importadas · {batch.duplicate_rows} duplicadas · {batch.rejected_rows} rejeitadas</small></div><button className="opi-btn" type="button" disabled={downloadBusy===batch.id} onClick={()=>void downloadOriginal(batch)}>{downloadBusy===batch.id?"Gerando...":"Baixar original"}</button></div>)}</div>}
    </div>
  </section>;
}
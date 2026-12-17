"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { criarCliente } from "@/lib/supabase/client";
import "./tasks-workspace.css";

type TaskStatus = "todo" | "in_progress" | "waiting" | "done" | "cancelled";
type TaskPriority = "low" | "normal" | "high" | "urgent";
type TaskVisibility = "internal" | "client";

type TaskClient = {
  id: string;
  name: string;
  company_name: string | null;
};

type AgencyMember = {
  user_id: string;
  display_name: string;
  role: string;
};

const ROLE_LABELS: Record<string, string> = {
  owner: "Proprietário",
  admin: "Administrador",
  manager: "Gestor",
  member: "Equipe"
};

type TaskRow = {
  id: string;
  agency_id: string;
  client_id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  visibility: TaskVisibility;
  assigned_to: string | null;
  assignee_label: string | null;
  due_at: string | null;
  completed_at: string | null;
  source_module: string;
  created_by: string;
  created_at: string;
  updated_at: string;
};

type Props =
  | {
      mode: "agency";
      agencyId: string;
      clients: TaskClient[];
      userId: string;
      userName: string;
    }
  | {
      mode: "client";
      agencyId: string;
      clientId: string;
      userId: string;
    };

const SELECT_FIELDS =
  "id,agency_id,client_id,title,description,status,priority,visibility,assigned_to,assignee_label,due_at,completed_at,source_module,created_by,created_at,updated_at";

const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "A fazer",
  in_progress: "Em andamento",
  waiting: "Aguardando",
  done: "Concluída",
  cancelled: "Cancelada"
};

const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: "Baixa",
  normal: "Normal",
  high: "Alta",
  urgent: "Urgente"
};

function localDate(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
}

function taskDate(value: string | null) {
  if (!value) return "Sem prazo";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  }).format(new Date(value));
}

function isOverdue(task: TaskRow) {
  return Boolean(
    task.due_at &&
      task.due_at.slice(0, 10) < localDate(new Date()) &&
      task.status !== "done" &&
      task.status !== "cancelled"
  );
}

function clientLabel(client: TaskClient | undefined) {
  return client?.company_name || client?.name || "Empresa";
}

export default function TasksWorkspace(props: Props) {
  const supabase = useMemo(() => criarCliente(), []);
  const isAgency = props.mode === "agency";
  const clients = props.mode === "agency" ? props.clients : [];
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingTaskId, setSavingTaskId] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"open" | "all" | TaskStatus>("open");
  const [clientFilter, setClientFilter] = useState("all");
  const [assigneeFilter, setAssigneeFilter] = useState("all");
  const [agencyMembers, setAgencyMembers] = useState<AgencyMember[]>([]);
  const [memberWarning, setMemberWarning] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    clientId: props.mode === "agency" ? (props.clients[0]?.id || "") : props.clientId,
    title: "",
    description: "",
    dueDate: "",
    priority: "normal" as TaskPriority,
    visibility: "internal" as TaskVisibility,
    responsible: props.userId
  });

  const currentUserName = props.mode === "agency" ? props.userName : "Equipe Axon";
  const memberOptions = useMemo(() => {
    if (!isAgency) return [];
    const currentUser: AgencyMember = {
      user_id: props.userId,
      display_name: currentUserName,
      role: "member"
    };
    return agencyMembers.some((member) => member.user_id === props.userId)
      ? agencyMembers
      : [currentUser, ...agencyMembers];
  }, [agencyMembers, currentUserName, isAgency, props.userId]);

  const scopeKey = props.mode === "agency"
    ? "agency:" + props.agencyId
    : "client:" + props.clientId;

  useEffect(() => {
    if (!isAgency) return;
    let active = true;

    async function loadAgencyMembers() {
      const { data, error: membersError } = await supabase.rpc(
        "axon_client_list_agency_members",
        { p_agency_id: props.agencyId }
      );

      if (!active) return;
      if (membersError) {
        setAgencyMembers([]);
        setMemberWarning("Não foi possível carregar a equipe completa. Você ainda pode atribuir tarefas à sua própria conta.");
        return;
      }

      setAgencyMembers((data || []) as AgencyMember[]);
      setMemberWarning("");
    }

    void loadAgencyMembers();
    return () => { active = false; };
  }, [isAgency, props.agencyId, supabase]);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      let result;
      if (props.mode === "agency") {
        result = await supabase
          .from("axon_client_tasks")
          .select(SELECT_FIELDS)
          .eq("agency_id", props.agencyId)
          .order("due_at", { ascending: true, nullsFirst: false })
          .order("created_at", { ascending: false })
          .limit(200);
      } else {
        result = await supabase
          .from("axon_client_tasks")
          .select(SELECT_FIELDS)
          .eq("agency_id", props.agencyId)
          .eq("client_id", props.clientId)
          .eq("visibility", "client")
          .order("due_at", { ascending: true, nullsFirst: false })
          .order("created_at", { ascending: false })
          .limit(100);
      }

      if (result.error) throw result.error;
      setTasks((result.data || []) as TaskRow[]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível carregar as tarefas.");
    } finally {
      setLoading(false);
    }
  }, [props.agencyId, props.mode, props.mode === "client" ? props.clientId : "", supabase]);

  useEffect(() => {
    void loadTasks();
    const filter = props.mode === "agency"
      ? "agency_id=eq." + props.agencyId
      : "client_id=eq." + props.clientId;

    const channel = supabase
      .channel("axon-client-tasks-" + scopeKey)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "axon_client_tasks", filter },
        () => { void loadTasks(); }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadTasks, props.agencyId, props.mode, props.mode === "client" ? props.clientId : "", scopeKey, supabase]);

  const filteredTasks = tasks.filter((task) => {
    const matchesStatus =
      statusFilter === "all" ||
      (statusFilter === "open"
        ? task.status !== "done" && task.status !== "cancelled"
        : task.status === statusFilter);
    const matchesClient = !isAgency || clientFilter === "all" || task.client_id === clientFilter;
    const matchesAssignee =
      !isAgency ||
      assigneeFilter === "all" ||
      (assigneeFilter === "none" ? !task.assigned_to : task.assigned_to === assigneeFilter);
    const matchesSearch =
      !search.trim() ||
      (task.title + " " + (task.description || "") + " " + (task.assignee_label || ""))
        .toLocaleLowerCase("pt-BR")
        .includes(search.trim().toLocaleLowerCase("pt-BR"));
    return matchesStatus && matchesClient && matchesAssignee && matchesSearch;
  });

  const openCount = tasks.filter((task) => task.status !== "done" && task.status !== "cancelled").length;
  const inProgressCount = tasks.filter((task) => task.status === "in_progress").length;
  const overdueCount = tasks.filter(isOverdue).length;
  const doneCount = tasks.filter((task) => task.status === "done").length;

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (props.mode !== "agency") return;

    const title = form.title.trim();
    if (title.length < 2) {
      setError("Informe um título com pelo menos 2 caracteres.");
      return;
    }
    if (!form.clientId) {
      setError("Selecione a empresa vinculada à tarefa.");
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");

    try {
      const assignee = form.responsible === "none"
        ? null
        : memberOptions.find((member) => member.user_id === form.responsible) || null;
      if (form.responsible !== "none" && !assignee) {
        throw new Error("O responsável selecionado não faz mais parte da equipe. Escolha outra pessoa.");
      }
      const dueAt = form.dueDate
        ? new Date(form.dueDate + "T12:00:00").toISOString()
        : null;

      const { data, error: insertError } = await supabase
        .from("axon_client_tasks")
        .insert({
          agency_id: props.agencyId,
          client_id: form.clientId,
          title,
          description: form.description.trim() || null,
          status: "todo",
          priority: form.priority,
          visibility: form.visibility,
          assigned_to: assignee?.user_id || null,
          assignee_label: assignee?.display_name || null,
          due_at: dueAt,
          source_module: "manual",
          created_by: props.userId
        })
        .select(SELECT_FIELDS)
        .single();

      if (insertError) throw insertError;
      setTasks((current) => [data as TaskRow, ...current]);
      setForm({
        clientId: form.clientId,
        title: "",
        description: "",
        dueDate: "",
        priority: "normal",
        visibility: "internal",
        responsible: props.userId
      });
      setShowForm(false);
      setNotice(
        form.visibility === "client"
          ? "Tarefa criada e compartilhada no portal da empresa."
          : "Tarefa interna criada com sucesso."
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível criar a tarefa.");
    } finally {
      setSaving(false);
    }
  }

  async function updateTaskStatus(task: TaskRow, nextStatus: TaskStatus) {
    if (savingTaskId) return;
    if (props.mode === "client" && nextStatus === "cancelled") return;

    setSavingTaskId(task.id);
    setError("");
    setNotice("");

    try {
      const completedAt = nextStatus === "done" ? new Date().toISOString() : null;
      if (props.mode === "client") {
        const { error: updateError } = await supabase.rpc("axon_client_update_my_task_status", {
          p_task_id: task.id,
          p_status: nextStatus
        });
        if (updateError) throw updateError;
      } else {
        const { error: updateError } = await supabase
          .from("axon_client_tasks")
          .update({
            status: nextStatus,
            completed_at: completedAt,
            updated_at: new Date().toISOString()
          })
          .eq("id", task.id)
          .eq("agency_id", props.agencyId);
        if (updateError) throw updateError;
      }

      setTasks((current) =>
        current.map((item) =>
          item.id === task.id
            ? { ...item, status: nextStatus, completed_at: completedAt, updated_at: new Date().toISOString() }
            : item
        )
      );
      setNotice("Andamento atualizado.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível atualizar o andamento.");
    } finally {
      setSavingTaskId("");
    }
  }

  async function updateTaskAssignee(task: TaskRow, nextAssigneeId: string) {
    if (props.mode !== "agency" || savingTaskId) return;

    const assignee = nextAssigneeId === "none"
      ? null
      : memberOptions.find((member) => member.user_id === nextAssigneeId) || null;
    if (nextAssigneeId !== "none" && !assignee) {
      setError("Esse integrante não está mais disponível na equipe.");
      return;
    }

    setSavingTaskId(task.id);
    setError("");
    setNotice("");

    try {
      const { data, error: updateError } = await supabase
        .from("axon_client_tasks")
        .update({
          assigned_to: assignee?.user_id || null,
          assignee_label: assignee?.display_name || null,
          updated_at: new Date().toISOString()
        })
        .eq("id", task.id)
        .eq("agency_id", props.agencyId)
        .select(SELECT_FIELDS)
        .single();

      if (updateError) throw updateError;
      setTasks((current) => current.map((item) => item.id === task.id ? data as TaskRow : item));
      setNotice(assignee ? "Responsável atualizado." : "Tarefa deixada sem responsável.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível atualizar o responsável.");
    } finally {
      setSavingTaskId("");
    }
  }

  function renderAssigneeSelect(task: TaskRow) {
    if (props.mode !== "agency") return null;
    return (
      <label className="ax-task-assignee-control">
        <span>Responsável</span>
        <select
          value={task.assigned_to || "none"}
          disabled={savingTaskId === task.id}
          onChange={(event) => void updateTaskAssignee(task, event.target.value)}
          aria-label={"Alterar responsável de " + task.title}
        >
          <option value="none">A definir</option>
          {memberOptions.map((member) => (
            <option key={member.user_id} value={member.user_id}>
              {member.display_name} · {ROLE_LABELS[member.role] || "Equipe"}
            </option>
          ))}
        </select>
      </label>
    );
  }

  function renderStatusSelect(task: TaskRow) {
    const options: TaskStatus[] = isAgency
      ? ["todo", "in_progress", "waiting", "done", "cancelled"]
      : ["todo", "in_progress", "waiting", "done"];

    return (
      <label className="ax-task-status-control">
        <span>Status</span>
        <select
          value={task.status}
          disabled={savingTaskId === task.id}
          onChange={(event) => void updateTaskStatus(task, event.target.value as TaskStatus)}
          aria-label={"Atualizar status de " + task.title}
        >
          {options.map((status) => (
            <option key={status} value={status}>{STATUS_LABELS[status]}</option>
          ))}
        </select>
      </label>
    );
  }

  return (
    <section className={"ax-tasks-workspace " + (isAgency ? "is-agency" : "is-client")}>
      <header className="ax-tasks-header">
        <div>
          <span className="ax-task-eyebrow">{isAgency ? "OPERAÇÃO DA AGÊNCIA" : "ACOMPANHAMENTO DA EMPRESA"}</span>
          <h2>{isAgency ? "Central de tarefas" : "Tarefas e próximos passos"}</h2>
          <p>
            {isAgency
              ? "Organize a execução da equipe e compartilhe com cada empresa apenas o que ela precisa acompanhar."
              : "Acompanhe o que está em andamento e atualize a equipe quando uma atividade avançar."}
          </p>
        </div>
        {isAgency && (
          <button className="ax-task-primary" type="button" onClick={() => { setShowForm((value) => !value); setError(""); }}>
            {showForm ? "Fechar formulário" : "＋ Nova tarefa"}
          </button>
        )}
      </header>

      <div className="ax-task-metrics">
        <article><span>Em aberto</span><strong>{openCount}</strong></article>
        <article><span>Em andamento</span><strong>{inProgressCount}</strong></article>
        <article className={overdueCount > 0 ? "is-alert" : ""}><span>Vencidas</span><strong>{overdueCount}</strong></article>
        <article><span>Concluídas</span><strong>{doneCount}</strong></article>
      </div>

      {showForm && isAgency && (
        <form className="ax-task-form" onSubmit={createTask}>
          <div className="ax-task-form-heading">
            <div><b>Nova tarefa</b><span>Defina o que precisa ser feito, para qual empresa e quem deve acompanhar.</span></div>
          </div>
          <div className="ax-task-form-grid">
            <label className="wide">
              <span>Empresa</span>
              <select required value={form.clientId} onChange={(event) => setForm((current) => ({ ...current, clientId: event.target.value }))}>
                {clients.filter((client) => client.id).map((client) => (
                  <option key={client.id} value={client.id}>{clientLabel(client)}</option>
                ))}
              </select>
            </label>
            <label className="wide">
              <span>Título da tarefa</span>
              <input required minLength={2} maxLength={180} value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} placeholder="Ex.: Aprovar roteiro da campanha de dezembro" />
            </label>
            <label className="wide">
              <span>Descrição</span>
              <textarea rows={3} maxLength={5000} value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} placeholder="Contexto, instruções e critério de conclusão…" />
            </label>
            <label>
              <span>Prazo</span>
              <input type="date" value={form.dueDate} onChange={(event) => setForm((current) => ({ ...current, dueDate: event.target.value }))} />
            </label>
            <label>
              <span>Prioridade</span>
              <select value={form.priority} onChange={(event) => setForm((current) => ({ ...current, priority: event.target.value as TaskPriority }))}>
                <option value="low">Baixa</option><option value="normal">Normal</option><option value="high">Alta</option><option value="urgent">Urgente</option>
              </select>
            </label>
            <label>
              <span>Responsável</span>
              <select value={form.responsible} onChange={(event) => setForm((current) => ({ ...current, responsible: event.target.value }))}>
                <option value="none">A definir</option>
                {memberOptions.map((member) => (
                  <option key={member.user_id} value={member.user_id}>
                    {member.display_name} · {ROLE_LABELS[member.role] || "Equipe"}
                  </option>
                ))}
              </select>
              {memberWarning && <small className="ax-task-member-warning">{memberWarning}</small>}
            </label>
            <label>
              <span>Visibilidade</span>
              <select value={form.visibility} onChange={(event) => setForm((current) => ({ ...current, visibility: event.target.value as TaskVisibility }))}>
                <option value="internal">Somente equipe Axon</option>
                <option value="client">Compartilhar no portal do cliente</option>
              </select>
            </label>
          </div>
          <div className="ax-task-form-footer">
            <span>As tarefas internas nunca aparecem no portal da empresa.</span>
            <button className="ax-task-primary" disabled={saving || clients.length === 0}>{saving ? "Salvando…" : "Criar tarefa"}</button>
          </div>
        </form>
      )}

      {notice && <div className="ax-task-notice" role="status">{notice}</div>}
      {error && <div className="ax-task-error" role="alert">{error}</div>}

      <div className="ax-task-toolbar">
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar tarefa…" aria-label="Buscar tarefas" />
        <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)} aria-label="Filtrar tarefas por status">
          <option value="open">Em aberto</option>
          <option value="all">Todas</option>
          <option value="todo">A fazer</option>
          <option value="in_progress">Em andamento</option>
          <option value="waiting">Aguardando</option>
          <option value="done">Concluídas</option>
          {isAgency && <option value="cancelled">Canceladas</option>}
        </select>
        {isAgency && (
          <select value={clientFilter} onChange={(event) => setClientFilter(event.target.value)} aria-label="Filtrar tarefas por empresa">
            <option value="all">Todas as empresas</option>
            {clients.map((client) => <option key={client.id} value={client.id}>{clientLabel(client)}</option>)}
          </select>
        )}
        {isAgency && (
          <select value={assigneeFilter} onChange={(event) => setAssigneeFilter(event.target.value)} aria-label="Filtrar tarefas por responsável">
            <option value="all">Todos os responsáveis</option>
            <option value="none">Sem responsável</option>
            {memberOptions.map((member) => (
              <option key={member.user_id} value={member.user_id}>{member.display_name}</option>
            ))}
          </select>
        )}
      </div>

      {loading ? (
        <div className="ax-task-empty">Carregando tarefas…</div>
      ) : filteredTasks.length === 0 ? (
        <div className="ax-task-empty">
          <span className="ax-task-empty-icon">✓</span>
          <b>{tasks.length === 0 ? "Nenhuma tarefa por enquanto" : "Nenhuma tarefa encontrada"}</b>
          <p>
            {tasks.length === 0
              ? isAgency ? "Crie a primeira tarefa para organizar a operação de um cliente." : "Quando a equipe compartilhar uma tarefa, ela aparecerá aqui."
              : "Ajuste os filtros ou a busca para encontrar outras tarefas."}
          </p>
        </div>
      ) : (
        <div className="ax-task-list">
          {filteredTasks.map((task) => {
            const overdue = isOverdue(task);
            const company = isAgency ? clientLabel(clients.find((client) => client.id === task.client_id)) : "";
            return (
              <article className={"ax-task-card " + (overdue ? "is-overdue" : "")} key={task.id}>
                <div className="ax-task-card-main">
                  <div className="ax-task-card-title-row">
                    <h3>{task.title}</h3>
                    <span className={"ax-task-priority " + task.priority}>{PRIORITY_LABELS[task.priority]}</span>
                  </div>
                  {task.description && <p className="ax-task-description">{task.description}</p>}
                  <div className="ax-task-meta">
                    {isAgency && <span className="ax-task-company">{company}</span>}
                    <span className={"ax-task-visibility " + task.visibility}>{task.visibility === "client" ? "Compartilhada" : "Interna"}</span>
                    <span>Responsável: {task.assigned_to ? task.assignee_label || "Membro da equipe" : "A definir"}</span>
                    <span className={overdue ? "is-overdue" : ""}>{overdue ? "Vencida em " : "Prazo: "}{taskDate(task.due_at)}</span>
                  </div>
                </div>
                <div className="ax-task-card-side">
                  {isAgency && renderAssigneeSelect(task)}
                  {renderStatusSelect(task)}
                  <span className={"ax-task-status-pill " + task.status}>{STATUS_LABELS[task.status]}</span>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <p className="ax-task-footnote">
        {isAgency
          ? "As alterações são registradas por empresa. Apenas tarefas marcadas como compartilhadas ficam visíveis ao cliente."
          : "Você visualiza apenas tarefas compartilhadas pela equipe Axon para esta empresa."}
      </p>
    </section>
  );
}

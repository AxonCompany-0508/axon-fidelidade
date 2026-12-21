"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { criarCliente } from "@/lib/supabase/client";
import "./tasks-workspace.css";

type TaskStatus = "todo" | "in_progress" | "waiting" | "done" | "cancelled";
type TaskPriority = "low" | "normal" | "high" | "urgent";
type TaskVisibility = "internal" | "client";
type CalendarView = "month" | "week" | "list";

type TaskClient = {
  id: string;
  name: string;
  company_name: string | null;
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

const WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

function localDate(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
}

function parseLocalDate(value: string) {
  const parts = value.split("-").map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
}

function addDays(value: Date, amount: number) {
  const next = new Date(value);
  next.setDate(next.getDate() + amount);
  return next;
}

function startOfWeek(value: Date) {
  const start = new Date(value);
  const mondayOffset = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - mondayOffset);
  return start;
}

function taskDateKey(task: TaskRow) {
  return task.due_at ? localDate(new Date(task.due_at)) : null;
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

function sortTasks(a: TaskRow, b: TaskRow) {
  const priorityOrder: Record<TaskPriority, number> = {
    urgent: 0,
    high: 1,
    normal: 2,
    low: 3
  };
  const aDue = a.due_at ? new Date(a.due_at).getTime() : Number.MAX_SAFE_INTEGER;
  const bDue = b.due_at ? new Date(b.due_at).getTime() : Number.MAX_SAFE_INTEGER;
  if (aDue !== bDue) return aDue - bDue;
  if (priorityOrder[a.priority] !== priorityOrder[b.priority]) {
    return priorityOrder[a.priority] - priorityOrder[b.priority];
  }
  return Date.parse(b.created_at) - Date.parse(a.created_at);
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
  const [calendarView, setCalendarView] = useState<CalendarView>("month");
  const [currentMonth, setCurrentMonth] = useState(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1, 12);
  });
  const [selectedDate, setSelectedDate] = useState(() => localDate(new Date()));
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    clientId: props.mode === "agency" ? (props.clients[0]?.id || "") : props.clientId,
    title: "",
    description: "",
    dueDate: "",
    priority: "normal" as TaskPriority,
    visibility: "internal" as TaskVisibility,
    responsible: "me"
  });

  const scopeKey = props.mode === "agency"
    ? "agency:" + props.agencyId
    : "client:" + props.clientId;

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

  const scopedTasks = useMemo(() => tasks.filter((task) => {
    const matchesClient = !isAgency || clientFilter === "all" || task.client_id === clientFilter;
    const searchable = (task.title + " " + (task.description || "") + " " + (task.assignee_label || ""))
      .toLocaleLowerCase("pt-BR");
    const matchesSearch = !search.trim() || searchable.includes(search.trim().toLocaleLowerCase("pt-BR"));
    return matchesClient && matchesSearch;
  }), [tasks, isAgency, clientFilter, search]);

  const filteredTasks = useMemo(() => scopedTasks.filter((task) => {
    return statusFilter === "all" ||
      (statusFilter === "open"
        ? task.status !== "done" && task.status !== "cancelled"
        : task.status === statusFilter);
  }), [scopedTasks, statusFilter]);

  const sortedTasks = useMemo(() => [...filteredTasks].sort(sortTasks), [filteredTasks]);
  const tasksByDate = useMemo(() => {
    const grouped = new Map<string, TaskRow[]>();
    for (const task of filteredTasks) {
      const key = taskDateKey(task);
      if (!key) continue;
      const current = grouped.get(key) || [];
      current.push(task);
      grouped.set(key, current);
    }
    for (const [key, value] of grouped) grouped.set(key, value.sort(sortTasks));
    return grouped;
  }, [filteredTasks]);

  const allTasksByDate = useMemo(() => {
    const grouped = new Map<string, TaskRow[]>();
    for (const task of scopedTasks) {
      const key = taskDateKey(task);
      if (!key) continue;
      const current = grouped.get(key) || [];
      current.push(task);
      grouped.set(key, current);
    }
    return grouped;
  }, [scopedTasks]);

  const openCount = tasks.filter((task) => task.status !== "done" && task.status !== "cancelled").length;
  const inProgressCount = tasks.filter((task) => task.status === "in_progress").length;
  const overdueCount = tasks.filter(isOverdue).length;
  const doneCount = tasks.filter((task) => task.status === "done").length;
  const todayKey = localDate(new Date());
  const selectedDateObject = parseLocalDate(selectedDate);
  const selectedDayTasks = tasksByDate.get(selectedDate) || [];
  const selectedDayAllTasks = allTasksByDate.get(selectedDate) || [];
  const selectedDayTrackableTasks = selectedDayAllTasks.filter((task) => task.status !== "cancelled");
  const selectedDayDone = selectedDayTrackableTasks.filter((task) => task.status === "done").length;
  const selectedDayProgress = selectedDayTrackableTasks.length
    ? Math.round((selectedDayDone / selectedDayTrackableTasks.length) * 100)
    : 0;

  const calendarDays = useMemo(() => {
    if (calendarView === "week") {
      const first = startOfWeek(parseLocalDate(selectedDate));
      return Array.from({ length: 7 }, (_, index) => addDays(first, index));
    }
    const firstOfMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1, 12);
    const first = startOfWeek(firstOfMonth);
    return Array.from({ length: 42 }, (_, index) => addDays(first, index));
  }, [calendarView, selectedDate, currentMonth]);

  const calendarHeading = calendarView === "week"
    ? new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" }).format(calendarDays[0]) +
      " – " +
      new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" }).format(calendarDays[6])
    : new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" }).format(currentMonth);
  const selectedDateHeading = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long"
  }).format(selectedDateObject);
  const selectedMonthKey = currentMonth.getMonth();

  function selectCalendarDay(value: Date) {
    setSelectedDate(localDate(value));
    setCurrentMonth(new Date(value.getFullYear(), value.getMonth(), 1, 12));
  }

  function navigateCalendar(direction: number) {
    if (calendarView === "week") {
      const next = addDays(selectedDateObject, direction * 7);
      setSelectedDate(localDate(next));
      setCurrentMonth(new Date(next.getFullYear(), next.getMonth(), 1, 12));
      return;
    }
    const nextMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + direction, 1, 12);
    setCurrentMonth(nextMonth);
    setSelectedDate(localDate(nextMonth));
  }

  function goToToday() {
    const today = new Date();
    setSelectedDate(localDate(today));
    setCurrentMonth(new Date(today.getFullYear(), today.getMonth(), 1, 12));
  }

  function openNewTask() {
    setForm((current) => ({ ...current, dueDate: selectedDate, clientId: clientFilter !== "all" ? clientFilter : current.clientId }));
    setShowForm(true);
    setError("");
    setNotice("");
  }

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
      const responsible = form.responsible === "me";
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
          assigned_to: responsible ? props.userId : null,
          assignee_label: responsible ? props.userName : null,
          due_at: dueAt,
          source_module: "manual",
          created_by: props.userId
        })
        .select(SELECT_FIELDS)
        .single();

      if (insertError) throw insertError;
      setTasks((current) => [data as TaskRow, ...current]);
      if (form.dueDate) selectCalendarDay(parseLocalDate(form.dueDate));
      setForm({
        clientId: form.clientId,
        title: "",
        description: "",
        dueDate: selectedDate,
        priority: "normal",
        visibility: "internal",
        responsible: "me"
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

  function renderTaskCard(task: TaskRow, compact = false) {
    const overdue = isOverdue(task);
    const company = isAgency ? clientLabel(clients.find((client) => client.id === task.client_id)) : "";
    return (
      <article className={"ax-task-card " + (overdue ? "is-overdue " : "") + (compact ? "is-compact" : "")} key={task.id}>
        <div className="ax-task-card-main">
          <div className="ax-task-card-title-row">
            <h3>{task.title}</h3>
            <span className={"ax-task-priority " + task.priority}>{PRIORITY_LABELS[task.priority]}</span>
          </div>
          {task.description && <p className="ax-task-description">{task.description}</p>}
          <div className="ax-task-meta">
            {isAgency && <span className="ax-task-company">{company}</span>}
            <span className={"ax-task-visibility " + task.visibility}>{task.visibility === "client" ? "Compartilhada" : "Interna"}</span>
            <span>Responsável: {task.assignee_label || "A definir"}</span>
            <span className={overdue ? "is-overdue" : ""}>{overdue ? "Vencida em " : "Prazo: "}{taskDate(task.due_at)}</span>
          </div>
        </div>
        <div className="ax-task-card-side">
          {renderStatusSelect(task)}
          <span className={"ax-task-status-pill " + task.status}>{STATUS_LABELS[task.status]}</span>
        </div>
      </article>
    );
  }

  function renderCalendarDay(day: Date, compact = false) {
    const key = localDate(day);
    const dayTasks = tasksByDate.get(key) || [];
    const done = dayTasks.filter((task) => task.status === "done").length;
    const overdue = dayTasks.filter(isOverdue).length;
    const isCurrentMonth = day.getMonth() === selectedMonthKey;
    const isSelected = key === selectedDate;
    const isToday = key === todayKey;

    return (
      <button
        key={key}
        type="button"
        className={[
          "ax-task-calendar-day",
          isSelected ? "is-selected" : "",
          isToday ? "is-today" : "",
          !isCurrentMonth && calendarView === "month" ? "is-outside" : "",
          compact ? "is-week-day" : ""
        ].filter(Boolean).join(" ")}
        onClick={() => selectCalendarDay(day)}
        aria-pressed={isSelected}
        aria-label={new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" }).format(day) + ", " + dayTasks.length + " tarefas"}
      >
        <span className="ax-task-calendar-day-top">
          <b>{day.getDate()}</b>
          <small>{dayTasks.length ? dayTasks.length + (dayTasks.length === 1 ? " tarefa" : " tarefas") : "—"}</small>
        </span>
        <span className="ax-task-calendar-markers" aria-hidden="true">
          {dayTasks.slice(0, 4).map((task) => (
            <i key={task.id} className={"status-" + task.status} />
          ))}
          {dayTasks.length > 4 && <em>+{dayTasks.length - 4}</em>}
        </span>
        <span className="ax-task-calendar-preview">
          {dayTasks.slice(0, compact ? 3 : 2).map((task) => (
            <span key={task.id} className={"priority-" + task.priority}>{task.title}</span>
          ))}
          {dayTasks.length > (compact ? 3 : 2) && <small>+{dayTasks.length - (compact ? 3 : 2)} outras</small>}
          {dayTasks.length > 0 && done === dayTasks.length && <small className="day-complete">Dia concluído</small>}
          {overdue > 0 && <small className="day-overdue">{overdue} atrasada(s)</small>}
        </span>
      </button>
    );
  }

  const noDateTasks = sortedTasks.filter((task) => !task.due_at);
  const datedTasks = sortedTasks.filter((task) => Boolean(task.due_at));
  const allDayCount = selectedDayTrackableTasks.length;
  const visibleTrackableCount = selectedDayTasks.filter((task) => task.status !== "cancelled").length;
  const hiddenByStatusCount = Math.max(0, allDayCount - visibleTrackableCount);

  return (
    <section className={"ax-tasks-workspace " + (isAgency ? "is-agency" : "is-client")}>
      <header className="ax-tasks-header ax-tasks-header-redesigned">
        <div>
          <span className="ax-task-eyebrow">{isAgency ? "PLANEJAMENTO E EXECUÇÃO" : "ACOMPANHAMENTO DA EMPRESA"}</span>
          <h2>{isAgency ? "Agenda de tarefas" : "Agenda e próximos passos"}</h2>
          <p>
            {isAgency
              ? "Tenha clareza sobre o que precisa avançar, o que está em andamento e o que já foi entregue."
              : "Acompanhe as atividades compartilhadas pela equipe e atualize o andamento de cada uma."}
          </p>
        </div>
        {isAgency && (
          <button className="ax-task-primary" type="button" onClick={openNewTask}>
            ＋ Nova tarefa
          </button>
        )}
      </header>

      <div className="ax-task-metrics">
        <article><span>Em aberto</span><strong>{openCount}</strong><small>Precisam avançar</small></article>
        <article><span>Em andamento</span><strong>{inProgressCount}</strong><small>Em execução</small></article>
        <article className={overdueCount > 0 ? "is-alert" : ""}><span>Vencidas</span><strong>{overdueCount}</strong><small>{overdueCount ? "Precisam de atenção" : "Tudo em dia"}</small></article>
        <article><span>Concluídas</span><strong>{doneCount}</strong><small>Entregas realizadas</small></article>
      </div>

      {showForm && isAgency && (
        <form className="ax-task-form" onSubmit={createTask}>
          <div className="ax-task-form-heading">
            <div><b>Nova tarefa</b><span>A atividade ficará vinculada à empresa e à data escolhida.</span></div>
            <button className="ax-task-form-close" type="button" onClick={() => setShowForm(false)} aria-label="Fechar formulário">×</button>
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
              <input required minLength={2} maxLength={180} value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} placeholder="Ex.: Aprovar roteiro da campanha" />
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
                <option value="me">{props.mode === "agency" ? props.userName : "Equipe Axon"}</option>
                <option value="none">A definir</option>
              </select>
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

      <div className="ax-task-toolbar ax-task-toolbar-redesigned">
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar tarefa, responsável ou descrição…" aria-label="Buscar tarefas" />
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
        <div className="ax-task-view-switch" role="group" aria-label="Modo de visualização">
          <button type="button" className={calendarView === "month" ? "active" : ""} onClick={() => setCalendarView("month")} aria-pressed={calendarView === "month"}>Mês</button>
          <button type="button" className={calendarView === "week" ? "active" : ""} onClick={() => setCalendarView("week")} aria-pressed={calendarView === "week"}>Semana</button>
          <button type="button" className={calendarView === "list" ? "active" : ""} onClick={() => setCalendarView("list")} aria-pressed={calendarView === "list"}>Lista</button>
        </div>
      </div>

      {loading ? (
        <div className="ax-task-empty">Carregando agenda…</div>
      ) : (
        <>
          {calendarView === "list" && filteredTasks.length === 0 ? (
            <div className="ax-task-empty">
              <span className="ax-task-empty-icon">✓</span>
              <b>{tasks.length === 0 ? "Sua agenda está livre" : "Nenhuma tarefa encontrada"}</b>
              <p>{tasks.length === 0
                ? isAgency ? "Crie a primeira tarefa e organize as próximas entregas da operação." : "Quando a equipe compartilhar uma atividade, ela aparecerá aqui."
                : "Ajuste os filtros para localizar outras atividades."}</p>
              {isAgency && tasks.length === 0 && <button type="button" className="ax-task-primary" onClick={openNewTask}>Criar primeira tarefa</button>}
            </div>
          ) : calendarView === "list" ? (
            <section className="ax-task-list-view">
              <div className="ax-task-list-heading">
                <div><span>VISÃO CONSOLIDADA</span><b>{filteredTasks.length} atividades encontradas</b></div>
                <button type="button" onClick={goToToday}>Ir para hoje</button>
              </div>
              {datedTasks.map((task) => (
                <div className="ax-task-list-row" key={task.id}>
                  <div className="ax-task-list-date">
                    <b>{new Intl.DateTimeFormat("pt-BR", { day: "2-digit" }).format(new Date(task.due_at as string))}</b>
                    <span>{new Intl.DateTimeFormat("pt-BR", { month: "short" }).format(new Date(task.due_at as string))}</span>
                  </div>
                  <div className="ax-task-list-row-content">{renderTaskCard(task, true)}</div>
                </div>
              ))}
              {noDateTasks.length > 0 && (
                <div className="ax-task-undated">
                  <div className="ax-task-undated-heading"><b>Sem data definida</b><span>{noDateTasks.length} atividades</span></div>
                  {noDateTasks.map((task) => renderTaskCard(task, true))}
                </div>
              )}
            </section>
          ) : (
            <div className="ax-task-planner-layout">
              <section className="ax-task-calendar-card">
                <div className="ax-task-calendar-heading">
                  <div className="ax-task-calendar-heading-copy">
                    <span>PLANEJAMENTO DA EQUIPE</span>
                    <h3>{calendarHeading}</h3>
                    <p>Selecione um dia para abrir a agenda e acompanhar cada entrega.</p>
                  </div>
                  <div className="ax-task-calendar-nav">
                    <button type="button" onClick={() => navigateCalendar(-1)} aria-label="Período anterior">‹</button>
                    <button type="button" className="today-button" onClick={goToToday}>Hoje</button>
                    <button type="button" onClick={() => navigateCalendar(1)} aria-label="Próximo período">›</button>
                  </div>
                </div>
                <div className="ax-task-calendar-weekdays">
                  {WEEKDAYS.map((day) => <span key={day}>{day}</span>)}
                </div>
                <div className={"ax-task-calendar-grid " + (calendarView === "week" ? "is-week-view" : "")}>
                  {calendarDays.map((day) => renderCalendarDay(day, calendarView === "week"))}
                </div>
                {noDateTasks.length > 0 && (
                  <div className="ax-task-undated-hint">
                    <span>{noDateTasks.length} tarefa(s) sem prazo definido</span>
                    <button type="button" onClick={() => setCalendarView("list")}>Ver na lista</button>
                  </div>
                )}
                <div className="ax-task-calendar-legend">
                  <span><i className="status-done" /> Concluída</span>
                  <span><i className="status-in_progress" /> Em andamento</span>
                  <span><i className="status-todo" /> Pendente</span>
                  <span><i className="status-waiting" /> Aguardando</span>
                </div>
              </section>

              <aside className="ax-task-day-panel">
                <div className="ax-task-day-panel-heading">
                  <div>
                    <span>PLANO DO DIA</span>
                    <h3>{selectedDateHeading}</h3>
                  </div>
                  <div className="ax-task-day-count"><b>{selectedDayTasks.length}</b><small>{selectedDayTasks.length === 1 ? "tarefa" : "tarefas"}</small></div>
                </div>
                {allDayCount > 0 ? (
                  <div className="ax-task-day-progress">
                    <div><span>Progresso do dia</span><b>{selectedDayDone}/{allDayCount}</b></div>
                    <div className="ax-task-progress-track"><i style={{ width: selectedDayProgress + "%" }} /></div>
                    <small>{selectedDayProgress}% concluído{hiddenByStatusCount > 0 ? " · " + hiddenByStatusCount + " oculta(s) pelo filtro" : ""}</small>
                  </div>
                ) : (
                  <div className="ax-task-day-progress is-empty">
                    <b>Um espaço para avançar</b>
                    <small>Nenhuma atividade programada para esta data.</small>
                  </div>
                )}
                <div className="ax-task-day-list">
                  {selectedDayTasks.length > 0 ? selectedDayTasks.map((task) => renderTaskCard(task, true)) : (
                    <div className="ax-task-day-empty">
                      <span>✦</span>
                      <b>{allDayCount > 0 ? "Nada neste filtro" : "Dia sem tarefas"}</b>
                      <p>{allDayCount > 0
                        ? "Existem atividades nesta data, mas elas não correspondem ao status selecionado."
                        : isAgency ? "Use este espaço para organizar a próxima entrega." : "Nenhuma atividade foi programada para este dia."}</p>
                    </div>
                  )}
                </div>
                {isAgency && (
                  <button type="button" className="ax-task-day-add" onClick={openNewTask}>
                    <span>＋</span> Adicionar tarefa neste dia
                  </button>
                )}
                <div className="ax-task-day-footer">
                  <span>{isAgency ? "Privacidade por empresa preservada" : "Somente tarefas compartilhadas pela Axon"}</span>
                </div>
              </aside>
            </div>
          )}
        </>
      )}

      <p className="ax-task-footnote">
        {isAgency
          ? "As tarefas continuam vinculadas à empresa, ao responsável e à visibilidade definida. Apenas as compartilhadas aparecem no portal do cliente."
          : "Você visualiza apenas tarefas compartilhadas pela equipe Axon para esta empresa."}
      </p>
    </section>
  );
}

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

async function source(path) {
  return readFile(new URL("../" + path, import.meta.url), "utf8");
}

test("tasks workspace opens in a monthly calendar with a selectable daily plan", async () => {
  const code = await source("src/app/axon-client/_components/TasksWorkspace.tsx");
  assert.match(code, /useState<CalendarView>\("month"\)/);
  assert.match(code, /Array\.from\(\{ length: 42 \}/);
  assert.match(code, /const selectedDayTasks = tasksByDate\.get\(selectedDate\)/);
  assert.match(code, /className="ax-task-day-panel"/);
  assert.match(code, /PLANO DO DIA/);
  assert.match(code, /onClick=\{\(\) => selectCalendarDay\(day\)\}/);
});

test("calendar offers month, week and consolidated list views", async () => {
  const code = await source("src/app/axon-client/_components/TasksWorkspace.tsx");
  assert.match(code, /setCalendarView\("month"\)/);
  assert.match(code, /setCalendarView\("week"\)/);
  assert.match(code, /setCalendarView\("list"\)/);
  assert.match(code, /Ir para hoje/);
  assert.match(code, /Sem data definida/);
});

test("daily plan calculates progress and keeps quick status updates", async () => {
  const code = await source("src/app/axon-client/_components/TasksWorkspace.tsx");
  assert.match(code, /selectedDayDone \/ selectedDayTrackableTasks\.length/);
  assert.match(code, /selectedDayProgress/);
  assert.match(code, /renderStatusSelect\(task\)/);
  assert.match(code, /updateTaskStatus\(task, event\.target\.value as TaskStatus\)/);
});

test("new task created from a selected day receives that date and selected client filter", async () => {
  const code = await source("src/app/axon-client/_components/TasksWorkspace.tsx");
  assert.match(code, /dueDate: selectedDate/);
  assert.match(code, /clientId: clientFilter !== "all" \? clientFilter : current\.clientId/);
  assert.match(code, /new Date\(form\.dueDate \+ "T12:00:00"\)/);
});

test("redesign preserves tenant isolation and client task permissions", async () => {
  const code = await source("src/app/axon-client/_components/TasksWorkspace.tsx");
  assert.match(code, /\.eq\("agency_id", props\.agencyId\)/);
  assert.match(code, /\.eq\("client_id", props\.clientId\)/);
  assert.match(code, /\.eq\("visibility", "client"\)/);
  assert.match(code, /rpc\("axon_client_update_my_task_status"/);
  assert.match(code, /created_by: props\.userId/);
  assert.match(code, /visibility: form\.visibility/);
});

test("task workspace has responsive calendar, day panel and list styles", async () => {
  const css = await source("src/app/axon-client/_components/tasks-workspace.css");
  assert.match(css, /\.ax-task-planner-layout/);
  assert.match(css, /\.ax-task-calendar-grid/);
  assert.match(css, /\.ax-task-day-panel/);
  assert.match(css, /@media\(max-width:760px\)/);
  assert.match(css, /\.ax-task-list-view/);
});

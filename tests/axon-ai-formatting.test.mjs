import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

async function source(path) {
  return readFile(new URL("../" + path, import.meta.url), "utf8");
}

test("AXON Core formats assistant Markdown as readable interface blocks", async () => {
  const renderer = await source("src/app/axon-client/_components/AxonAIMessageContent.tsx");
  assert.match(renderer, /function renderBlocks/);
  assert.match(renderer, /<h3 key=/);
  assert.match(renderer, /<ul key=/);
  assert.match(renderer, /<ol key=/);
  assert.match(renderer, /axon-ai-table-wrap/);
  assert.match(renderer, /axon-ai-metric-grid/);
  assert.match(renderer, /rel="noopener noreferrer"/);
  assert.doesNotMatch(renderer, /dangerouslySetInnerHTML/);
});

test("AXON AI chat hides tool-call metadata from the conversation", async () => {
  const chat = await source("src/app/axon-client/_components/AxonAIChat.tsx");
  assert.match(chat, /AxonAIMessageContent/);
  assert.match(chat, /Chamadas de ferramentas são metadados internos/);
  assert.doesNotMatch(chat, /Consulta de dados executada/);
});

test("AXON CORE uses a consistent concise editorial standard", async () => {
  const agent = await source("src/lib/axon-ai/agent.ts");
  assert.match(agent, /PADRÃO DE APRESENTAÇÃO/);
  assert.match(agent, /perguntas objetivas/);
  assert.match(agent, /tabelas somente quando houver comparação real/);
  assert.match(agent, /interface os exibe como cartões compactos/);
  assert.match(agent, /Não recomende aumentos de orçamento específicos somente com base em ROAS/);
});


test("AXON AI omits tool-only assistant turns instead of rendering empty message bubbles", async () => {
  const chat = await source("src/app/axon-client/_components/AxonAIChat.tsx");
  assert.match(chat, /messages\.filter\(\(message\) => message\.parts\.some/);
  assert.match(chat, /part\.type === "text" && part\.text\.trim\(\)\.length > 0/);
  assert.match(chat, /Chamadas de ferramentas são metadados internos/);
});

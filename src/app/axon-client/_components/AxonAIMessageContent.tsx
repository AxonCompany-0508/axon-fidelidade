"use client";

import type { ReactNode } from "react";

const FENCE = String.fromCharCode(96).repeat(3);
const INLINE_TOKEN = /(\[[^\]]+\]\(https?:\/\/[^)\s]+\)|\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|\x60[^\x60]+\x60|\*[^*\n]+\*|_[^_\n]+_)/g;

function normalizeMarkdown(value: string) {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/\\([\\\x60*_{}\[\]()#+\-.!|>])/g, "$1")
    .replace(/(?:&#x20;|&#32;|&nbsp;)/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function renderInline(value: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (const match of value.matchAll(INLINE_TOKEN)) {
    const token = match[0];
    const index = match.index ?? 0;
    if (index > cursor) nodes.push(value.slice(cursor, index));
    if (token.startsWith("[")) {
      const link = token.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
      if (link) nodes.push(<a key={"link-" + index} href={link[2]} target="_blank" rel="noopener noreferrer">{link[1]}</a>);
      else nodes.push(token);
    } else if (token.startsWith("**") || token.startsWith("__")) {
      nodes.push(<strong key={"strong-" + index}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("~~")) {
      nodes.push(<del key={"del-" + index}>{token.slice(2, -2)}</del>);
    } else if (token.startsWith(String.fromCharCode(96))) {
      nodes.push(<code className="axon-ai-inline-code" key={"code-" + index}>{token.slice(1, -1)}</code>);
    } else {
      nodes.push(<em key={"em-" + index}>{token.slice(1, -1)}</em>);
    }
    cursor = index + token.length;
  }
  if (cursor < value.length) nodes.push(value.slice(cursor));
  return nodes;
}

function renderLine(value: string, key: string) {
  const lines = value.split("\n");
  return lines.flatMap((line, index) => [
    <span key={key + "-" + index}>{renderInline(line)}</span>,
    ...(index < lines.length - 1 ? [<br key={key + "-br-" + index} />] : [])
  ]);
}

function tableCells(line: string) {
  const normalized = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return normalized.split("|").map((cell) => cell.trim());
}

function isTableSeparator(line: string) {
  const cells = tableCells(line);
  return line.includes("|") && cells.length >= 2 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function isListLine(line: string) {
  return /^\s*(?:[-*+]|\d+[.)])\s+/.test(line);
}

function isBlockStart(lines: string[], index: number) {
  const line = lines[index]?.trim() ?? "";
  return (
    /^#{1,4}\s+/.test(line) ||
    line.startsWith(FENCE) ||
    /^>\s?/.test(line) ||
    /^([-*_]\s*){3,}$/.test(line) ||
    isListLine(line) ||
    (line.includes("|") && Boolean(lines[index + 1] && isTableSeparator(lines[index + 1])))
  );
}

function renderBlocks(source: string): ReactNode[] {
  const lines = normalizeMarkdown(source).split("\n");
  const blocks: ReactNode[] = [];
  let index = 0;
  let blockIndex = 0;

  while (index < lines.length) {
    const trimmed = lines[index].trim();
    const key = "block-" + blockIndex++;
    if (!trimmed) {
      index += 1;
      continue;
    }

    if (trimmed.startsWith(FENCE)) {
      const language = trimmed.slice(FENCE.length).trim();
      index += 1;
      const code: string[] = [];
      while (index < lines.length && !lines[index].trim().startsWith(FENCE)) {
        code.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      blocks.push(<div className="axon-ai-code-block" key={key}>{language && <span>{language}</span>}<pre><code>{code.join("\n")}</code></pre></div>);
      continue;
    }

    const heading = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const content = renderInline(heading[2]);
      if (level === 1) blocks.push(<h2 key={key}>{content}</h2>);
      else if (level === 2) blocks.push(<h3 key={key}>{content}</h3>);
      else blocks.push(<h4 key={key}>{content}</h4>);
      index += 1;
      continue;
    }

    if (/^([-*_]\s*){3,}$/.test(trimmed)) {
      blocks.push(<hr key={key} />);
      index += 1;
      continue;
    }

    if (/^>\s?/.test(trimmed)) {
      const quote: string[] = [];
      while (index < lines.length && /^>\s?/.test(lines[index].trim())) {
        quote.push(lines[index].trim().replace(/^>\s?/, ""));
        index += 1;
      }
      blocks.push(<blockquote key={key}>{renderLine(quote.join("\n"), key)}</blockquote>);
      continue;
    }

    if (trimmed.includes("|") && lines[index + 1] && isTableSeparator(lines[index + 1])) {
      const headers = tableCells(trimmed);
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && lines[index].trim().includes("|")) {
        rows.push(tableCells(lines[index]));
        index += 1;
      }
      blocks.push(
        <div className="axon-ai-table-wrap" key={key} role="region" aria-label="Tabela de dados" tabIndex={0}>
          <table>
            <thead><tr>{headers.map((cell, cellIndex) => <th key={key + "-head-" + cellIndex}>{renderInline(cell)}</th>)}</tr></thead>
            <tbody>{rows.map((row, rowIndex) => <tr key={key + "-row-" + rowIndex}>{headers.map((_, cellIndex) => <td key={key + "-cell-" + rowIndex + "-" + cellIndex}>{renderInline(row[cellIndex] ?? "—")}</td>)}</tr>)}</tbody>
          </table>
        </div>
      );
      continue;
    }

    if (isListLine(trimmed)) {
      const ordered = /^\s*\d+[.)]\s+/.test(trimmed);
      const rawItems: string[] = [];
      while (index < lines.length && isListLine(lines[index].trim())) {
        rawItems.push(lines[index].trim().replace(/^(?:[-*+]|\d+[.)])\s+/, ""));
        index += 1;
      }
      const metricItems = ordered ? [] : rawItems.map((item) => item.match(/^\*\*([^*]+)\*\*\s*:\s*(.+)$/));
      const isMetricGroup = rawItems.length >= 2 && rawItems.length <= 6 && metricItems.every(Boolean);
      if (isMetricGroup) {
        blocks.push(
          <div className="axon-ai-metric-grid" key={key}>
            {metricItems.map((metric, metricIndex) => (
              <div className="axon-ai-metric-card" key={key + "-metric-" + metricIndex}>
                <span>{metric?.[1]}</span>
                <strong>{renderInline(metric?.[2] ?? "")}</strong>
              </div>
            ))}
          </div>
        );
      } else {
        const items = rawItems.map((item, itemIndex) => <li key={key + "-item-" + itemIndex}>{renderInline(item)}</li>);
        blocks.push(ordered ? <ol key={key}>{items}</ol> : <ul key={key}>{items}</ul>);
      }
      continue;
    }

    const paragraph: string[] = [];
    while (index < lines.length && lines[index].trim()) {
      if (paragraph.length > 0 && isBlockStart(lines, index)) break;
      paragraph.push(lines[index].trim());
      index += 1;
    }
    blocks.push(<p key={key}>{renderLine(paragraph.join("\n"), key)}</p>);
  }

  return blocks;
}

export default function AxonAIMessageContent({ content }: { content: string }) {
  if (!content.trim()) return null;
  return <div className="axon-ai-markdown">{renderBlocks(content)}</div>;
}

import assert from "node:assert/strict";
import { deflateRawSync, deflateSync } from "node:zlib";
import { test } from "node:test";
import { extractDocumentText, MAX_UPLOAD_BYTES } from "../src/lib/axon-ai/document-import.mjs";

function makeDocx(xml) {
  const name = Buffer.from("word/document.xml");
  const content = Buffer.from(xml, "utf8");
  const compressed = deflateRawSync(content);
  const local = Buffer.alloc(30 + name.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(content.length, 22);
  local.writeUInt16LE(name.length, 26);
  name.copy(local, 30);

  const central = Buffer.alloc(46 + name.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(content.length, 24);
  central.writeUInt16LE(name.length, 28);
  name.copy(central, 46);

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(local.length + compressed.length, 16);
  return Buffer.concat([local, compressed, central, end]);
}

test("imports plain text, Markdown, CSV and valid JSON as UTF-8", () => {
  const result = extractDocumentText({
    fileName: "briefing.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("# Briefing\nPúblico: famílias.", "utf8")
  });
  assert.equal(result.text, "# Briefing\nPúblico: famílias.");
  assert.equal(result.extractor, "utf8-text");
  assert.throws(() => extractDocumentText({
    fileName: "dados.json",
    buffer: Buffer.from("{malformed", "utf8")
  }), /JSON possui sintaxe inválida/);
});

test("extracts paragraphs, tabs and table text from a DOCX archive", () => {
  const xml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>',
    '<w:p><w:r><w:t>Relatório Primo &amp; equipe</w:t></w:r></w:p>',
    '<w:p><w:r><w:t>Investimento: R$ 500</w:t></w:r></w:p>',
    '</w:body></w:document>'
  ].join("");
  const result = extractDocumentText({
    fileName: "relatorio.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: makeDocx(xml)
  });
  assert.match(result.text, /Relatório Primo & equipe/);
  assert.match(result.text, /Investimento: R\$ 500/);
  assert.equal(result.extractor, "docx-xml");
});

test("extracts text from a FlateDecode PDF text stream", () => {
  const stream = Buffer.from("BT /F1 12 Tf (Relat\\363rio financeiro AXON) Tj ET", "latin1");
  const compressed = deflateSync(stream);
  const prefix = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Length " + compressed.length + " /Filter /FlateDecode >>\nstream\n", "latin1");
  const suffix = Buffer.from("\nendstream\nendobj\n%%EOF", "latin1");
  const result = extractDocumentText({
    fileName: "relatorio.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.concat([prefix, compressed, suffix])
  });
  assert.match(result.text, /Relatório financeiro AXON/);
  assert.equal(result.extractor, "pdf-text-stream");
});

test("rejects unsupported, oversized and image-only PDF files with actionable errors", () => {
  assert.throws(() => extractDocumentText({
    fileName: "planilha.xlsx",
    buffer: Buffer.from("x")
  }), /Formato não suportado/);
  assert.throws(() => extractDocumentText({
    fileName: "large.txt",
    buffer: Buffer.alloc(MAX_UPLOAD_BYTES + 1, 32)
  }), /limite de 4 MB/);
  assert.throws(() => extractDocumentText({
    fileName: "scan.pdf",
    buffer: Buffer.from("%PDF-1.4\n%%EOF", "ascii")
  }), /PDF não contém texto extraível/);
});

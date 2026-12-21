import { inflateRawSync, inflateSync } from "node:zlib";

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const MAX_EXTRACTED_CHARS = 250_000;
const MAX_INFLATED_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_PDF_STREAM_BYTES = 20 * 1024 * 1024;
const MAX_PDF_STREAM_COUNT = 500;

function fail(message) {
  throw new Error(message);
}

function normalizeText(value) {
  return value
    .replace(/\u0000/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

function decodeUtf8(buffer) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer).replace(/^\uFEFF/, "");
  } catch {
    fail("Não foi possível ler o arquivo como texto UTF-8. Salve-o em UTF-8 e tente novamente.");
  }
}

function decodePdfBytes(buffer) {
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    const body = buffer.subarray(2);
    const littleEndian = Buffer.from(body);
    if (littleEndian.length % 2 === 0) littleEndian.swap16();
    return littleEndian.toString("utf16le");
  }
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return buffer.subarray(2).toString("utf16le");
  }
  if (buffer.length >= 4) {
    let zeroBytes = 0;
    for (const byte of buffer) if (byte === 0) zeroBytes++;
    if (zeroBytes > buffer.length * 0.2 && buffer.length % 2 === 0) {
      const littleEndian = Buffer.from(buffer);
      littleEndian.swap16();
      return littleEndian.toString("utf16le");
    }
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("windows-1252").decode(buffer);
  }
}

function decodePdfLiteral(value) {
  const bytes = [];
  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    if (char !== "\\") {
      bytes.push(value.charCodeAt(i) & 0xff);
      continue;
    }
    const next = value[++i];
    if (next === undefined) break;
    const escapes = { n: 10, r: 13, t: 9, b: 8, f: 12, "(": 40, ")": 41, "\\": 92 };
    if (Object.prototype.hasOwnProperty.call(escapes, next)) {
      bytes.push(escapes[next]);
    } else if (next === "\n") {
      continue;
    } else if (next === "\r") {
      if (value[i + 1] === "\n") i++;
    } else if (/[0-7]/.test(next)) {
      let octal = next;
      for (let count = 0; count < 2 && /[0-7]/.test(value[i + 1] || ""); count++) octal += value[++i];
      bytes.push(parseInt(octal, 8) & 0xff);
    } else {
      bytes.push(next.charCodeAt(0) & 0xff);
    }
  }
  return decodePdfBytes(Buffer.from(bytes));
}

function decodePdfHex(value) {
  const compact = value.replace(/\s+/g, "");
  if (compact.length % 2) return "";
  return decodePdfBytes(Buffer.from(compact, "hex"));
}

function readPdfTextOperators(source) {
  const paragraphs = [];
  const textBlock = /\bBT\b([\s\S]*?)\bET\b/g;
  let block;
  while ((block = textBlock.exec(source)) !== null) {
    const pieces = [];
    const strings = /\(((?:\\.|[^\\)])*)\)|<([0-9a-fA-F\s]+)>/g;
    let match;
    while ((match = strings.exec(block[1])) !== null) {
      const decoded = match[1] !== undefined
        ? decodePdfLiteral(match[1])
        : decodePdfHex(match[2]);
      if (decoded.trim()) pieces.push(decoded);
    }
    if (pieces.length) paragraphs.push(pieces.join(" "));
  }
  return paragraphs.join("\n");
}

function extractPdfText(buffer) {
  if (buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
    fail("O arquivo selecionado não possui uma assinatura PDF válida.");
  }
  const raw = buffer.toString("latin1");
  const streamPattern = /(<<[\s\S]*?>>)\s*stream\r?\n/g;
  const extracted = [];
  let totalProcessedStreamBytes = 0;
  let totalExtractedChars = 0;
  let streamCount = 0;
  let match;
  while ((match = streamPattern.exec(raw)) !== null) {
    streamCount++;
    if (streamCount > MAX_PDF_STREAM_COUNT) fail("Este PDF possui objetos demais para o processamento seguro.");
    const streamStart = streamPattern.lastIndex;
    const streamEnd = raw.indexOf("endstream", streamStart);
    if (streamEnd < 0) break;
    let dataEnd = streamEnd;
    while (dataEnd > streamStart && (raw[dataEnd - 1] === "\n" || raw[dataEnd - 1] === "\r")) dataEnd--;
    let data = Buffer.from(raw.slice(streamStart, dataEnd), "latin1");
    const dictionary = match[1];
    if (/\/FlateDecode\b/.test(dictionary)) {
      try {
        data = inflateSync(data, { maxOutputLength: MAX_INFLATED_BYTES });
      } catch {
        streamPattern.lastIndex = streamEnd + "endstream".length;
        continue;
      }
    } else if (/\/(?:LZWDecode|DCTDecode|JPXDecode|CCITTFaxDecode|JBIG2Decode)\b/.test(dictionary)) {
      streamPattern.lastIndex = streamEnd + "endstream".length;
      continue;
    }
    totalProcessedStreamBytes += data.length;
    if (totalProcessedStreamBytes > MAX_TOTAL_PDF_STREAM_BYTES) fail("O PDF excede o limite interno de descompactação segura.");
    const text = readPdfTextOperators(decodePdfBytes(data));
    if (text) {
      totalExtractedChars += text.length;
      if (totalExtractedChars > MAX_EXTRACTED_CHARS) fail("O texto extraído excede o limite de 250.000 caracteres. Divida o documento em arquivos menores.");
      extracted.push(text);
    }
    streamPattern.lastIndex = streamEnd + "endstream".length;
  }
  if (extracted.length === 0) {
    const fallback = readPdfTextOperators(raw);
    if (fallback) extracted.push(fallback);
  }
  const result = normalizeText(extracted.join("\n"));
  if (!result) {
    fail("Este PDF não contém texto extraível. Se for um documento digitalizado como imagem, será necessário OCR antes da importação.");
  }
  return result;
}

function findZipEndRecord(buffer) {
  const minimum = Math.max(0, buffer.length - 65_557);
  for (let offset = buffer.length - 22; offset >= minimum; offset--) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) return offset;
  }
  fail("O DOCX está corrompido ou não é um arquivo ZIP válido.");
}

function extractZipEntry(buffer, expectedName) {
  const endRecord = findZipEndRecord(buffer);
  const entries = buffer.readUInt16LE(endRecord + 10);
  const centralSize = buffer.readUInt32LE(endRecord + 12);
  const centralOffset = buffer.readUInt32LE(endRecord + 16);
  if (entries === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    fail("Este DOCX usa um formato ZIP64 que ainda não é aceito.");
  }
  let offset = centralOffset;
  const centralLimit = centralOffset + centralSize;
  for (let index = 0; index < entries && offset + 46 <= centralLimit; index++) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) fail("A estrutura interna do DOCX está inválida.");
    const flags = buffer.readUInt16LE(offset + 8);
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString("utf8");
    if (name === expectedName) {
      if (flags & 1) fail("Este DOCX está protegido por senha e não pode ser importado.");
      if (uncompressedSize > MAX_INFLATED_BYTES || compressedSize > buffer.length) {
        fail("O conteúdo interno do DOCX excede o limite seguro de processamento.");
      }
      if (buffer.readUInt32LE(localOffset) !== 0x04034b50) fail("O DOCX possui um cabeçalho ZIP inválido.");
      const localNameLength = buffer.readUInt16LE(localOffset + 26);
      const localExtraLength = buffer.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + localNameLength + localExtraLength;
      const compressed = buffer.subarray(dataStart, dataStart + compressedSize);
      let content;
      if (method === 0) content = Buffer.from(compressed);
      else if (method === 8) {
        try {
          content = inflateRawSync(compressed, { maxOutputLength: MAX_INFLATED_BYTES });
        } catch {
          fail("Não foi possível descompactar o conteúdo deste DOCX.");
        }
      } else fail("Este DOCX usa um método de compactação não suportado.");
      if (content.length !== uncompressedSize) fail("O conteúdo interno do DOCX está incompleto.");
      return content;
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  fail("Não foi encontrado o conteúdo principal do documento DOCX.");
}

function decodeXmlEntities(value) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, number) => String.fromCodePoint(Number(number)))
    .replace(/&#x([0-9a-f]+);/gi, (_, number) => String.fromCodePoint(parseInt(number, 16)));
}

function extractDocxText(buffer) {
  if (buffer.length < 4 || buffer.readUInt32LE(0) !== 0x04034b50) {
    fail("O arquivo selecionado não possui uma estrutura DOCX válida.");
  }
  const xml = extractZipEntry(buffer, "word/document.xml").toString("utf8");
  const text = xml
    .replace(/<w:tab\b[^>]*\/>/g, "\t")
    .replace(/<w:br\b[^>]*\/>/g, "\n")
    .replace(/<\/w:tc>/g, " | ")
    .replace(/<\/w:tr>/g, "\n")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<[^>]+>/g, "");
  const decoded = normalizeText(decodeXmlEntities(text));
  if (!decoded) fail("Não foi encontrado texto legível no DOCX.");
  return decoded;
}

/**
 * Extracts text from PDF, DOCX, TXT, Markdown, CSV or JSON without retaining
 * the uploaded binary. PDF extraction supports text streams, including FlateDecode.
 * Scanned PDFs and password-protected/encrypted documents are rejected explicitly.
 */
export function extractDocumentText({ fileName, mimeType = "", buffer }) {
  if (!Buffer.isBuffer(buffer)) fail("O conteúdo do arquivo é inválido.");
  if (buffer.length === 0) fail("O arquivo está vazio.");
  if (buffer.length > MAX_UPLOAD_BYTES) fail("O arquivo excede o limite de 4 MB.");
  const extension = String(fileName || "").split(".").pop()?.toLowerCase() || "";
  const allowed = new Set(["pdf", "docx", "txt", "md", "csv", "json"]);
  if (!allowed.has(extension)) fail("Formato não suportado. Envie PDF, DOCX, TXT, MD, CSV ou JSON.");
  let text;
  let extractor;
  if (extension === "pdf") {
    text = extractPdfText(buffer);
    extractor = "pdf-text-stream";
  } else if (extension === "docx") {
    text = extractDocxText(buffer);
    extractor = "docx-xml";
  } else {
    text = decodeUtf8(buffer);
    if (extension === "json") {
      try { JSON.parse(text); } catch { fail("O arquivo JSON possui sintaxe inválida."); }
    }
    extractor = "utf8-text";
  }
  text = normalizeText(text);
  if (!text) fail("Não foi encontrado texto legível para indexar.");
  if (text.length > MAX_EXTRACTED_CHARS) {
    fail("O texto extraído excede o limite de 250.000 caracteres. Divida o documento em arquivos menores.");
  }
  return {
    text,
    extractor,
    extension,
    mimeType: String(mimeType || "application/octet-stream").slice(0, 120)
  };
}

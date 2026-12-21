export type ExtractedDocument = {
  text: string;
  extractor: "pdf-text-stream" | "docx-xml" | "utf8-text";
  extension: "pdf" | "docx" | "txt" | "md" | "csv" | "json";
  mimeType: string;
};

export const MAX_UPLOAD_BYTES: number;
export const MAX_EXTRACTED_CHARS: number;

export function extractDocumentText(input: {
  fileName: string;
  mimeType?: string;
  buffer: Buffer;
}): ExtractedDocument;

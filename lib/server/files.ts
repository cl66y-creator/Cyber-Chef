import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";
import type { ProcessedFile } from "../ai/types";
import { getLimits } from "./config";
import { ApiProblem } from "./http";
import { extractStrings, formatScanBlock, scanForFlags } from "./flagscan";

const TEXT_EXTENSIONS = new Set(["txt", "log", "md", "csv", "json", "xml", "yaml", "yml", "conf", "ini", "py", "js", "sh", "ps1", "html"]);
/** Binary challenge files. Never executed: only printable strings are extracted from the bytes. */
const BINARY_EXTENSIONS = new Set(["bin", "exe", "elf", "dll", "so", "dat", "pcap", "pcapng", "out", "o", "apk", "img", "raw", "mem", "dmp"]);
const IMAGE_MAGIC: Record<string, { mime: string; test: (bytes: Uint8Array) => boolean }> = {
  png: { mime: "image/png", test: (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  jpg: { mime: "image/jpeg", test: (b) => startsWith(b, [0xff, 0xd8, 0xff]) },
  jpeg: { mime: "image/jpeg", test: (b) => startsWith(b, [0xff, 0xd8, 0xff]) },
  webp: { mime: "image/webp", test: (b) => startsWith(b, [0x52, 0x49, 0x46, 0x46]) && b.length >= 12 && ascii(b.subarray(8, 12)) === "WEBP" },
};

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  if (bytes.length < signature.length) return false;
  for (let i = 0; i < signature.length; i++) if (bytes[i] !== signature[i]) return false;
  return true;
}

function ascii(bytes: Uint8Array): string {
  let out = "";
  for (const byte of bytes) out += String.fromCharCode(byte);
  return out;
}

export function extensionOf(name: string): string {
  const match = /\.([A-Za-z0-9]+)$/.exec(name.trim());
  return match ? match[1].toLowerCase() : "";
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

/** Remove paths, control characters, bidi controls and dangerous file-name characters. */
export function sanitizeFilename(input: string): string {
  let base = input.replace(/\\/g, "/").split("/").pop() ?? "";
  // eslint-disable-next-line no-control-regex
  base = base.replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "");
  base = base.replace(/[<>:"|?*]/g, "_").replace(/\s+/g, " ").trim();
  base = base.replace(/^\.+/, "").replace(/\.+$/, "");
  if (!base) base = "file";
  if (base.length > 120) {
    const ext = extensionOf(base);
    const keep = ext ? 120 - ext.length - 1 : 120;
    base = `${base.slice(0, Math.max(1, keep))}${ext ? `.${ext}` : ""}`;
  }
  return base;
}

function baseMime(ext: string): string {
  switch (ext) {
    case "txt":
    case "log":
    case "md":
    case "conf":
    case "ini":
      return "text/plain";
    case "csv":
      return "text/csv";
    case "json":
      return "application/json";
    case "xml":
      return "application/xml";
    case "yaml":
    case "yml":
      return "application/yaml";
    case "py":
      return "text/x-python";
    case "js":
      return "text/javascript";
    case "sh":
      return "application/x-sh";
    case "ps1":
      return "text/plain";
    case "html":
      return "text/html";
    case "pdf":
      return "application/pdf";
    case "docx":
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    case "png":
      return "image/png";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "webp":
      return "image/webp";
    default:
      return "application/octet-stream";
  }
}

function allowedExtensions(): string {
  return [...TEXT_EXTENSIONS, ...BINARY_EXTENSIONS, "pdf", "docx", "png", "jpg", "jpeg", "webp"].join(", ");
}

async function extractPdfText(bytes: Uint8Array, name: string): Promise<string> {
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>> | null = null;
  try {
    pdf = await getDocumentProxy(new Uint8Array(bytes));
    const result = await extractText(pdf, { mergePages: true });
    return typeof result.text === "string" ? result.text : "";
  } catch {
    throw new ApiProblem(422, "pdf_unreadable", `Could not extract text from "${name}". The PDF may be encrypted, scanned or damaged.`);
  } finally {
    if (pdf) {
      try {
        // destroy() exists at runtime on PDFDocumentProxy but is not in unpdf's public type.
        const doc = pdf as unknown as { destroy?: () => Promise<void> };
        await doc.destroy?.();
      } catch {
        // Ignore cleanup errors.
      }
    }
  }
}

async function extractDocxText(bytes: Uint8Array, name: string): Promise<string> {
  try {
    const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    return result.value ?? "";
  } catch {
    throw new ApiProblem(422, "docx_unreadable", `Could not extract text from "${name}". The DOCX file may be damaged or password protected.`);
  }
}

function unsupported(name: string, ext: string): ApiProblem {
  return new ApiProblem(
    415,
    "unsupported_file_type",
    `"${name}" is not a supported file type${ext ? ` (.${ext})` : ""}. Supported types: ${allowedExtensions()}.`,
  );
}

function decodeTextFile(bytes: Uint8Array, name: string, ext: string): string {
  if (bytes.length === 0) return "";
  if (bytes.includes(0)) {
    throw new ApiProblem(415, "file_type_mismatch", `"${name}" contains binary data that does not match the .${ext} extension, so it was rejected.`);
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new ApiProblem(415, "file_type_mismatch", `"${name}" is not valid UTF-8 text, so it was rejected as a .${ext} file.`);
  }
  return text.replace(/^\uFEFF/, "");
}

/** Validate and process one untrusted upload. Never execute or render the file. */
export async function processUploadedFile(file: File, options: { vision: boolean }): Promise<ProcessedFile> {
  const limits = getLimits();
  const name = sanitizeFilename(file.name || "file");
  const ext = extensionOf(name);
  if (!ext) throw unsupported(name, ext);

  const isText = TEXT_EXTENSIONS.has(ext);
  const isBinary = BINARY_EXTENSIONS.has(ext);
  const isPdf = ext === "pdf";
  const isDocx = ext === "docx";
  const imageSpec = IMAGE_MAGIC[ext];
  if (!isText && !isBinary && !isPdf && !isDocx && !imageSpec) throw unsupported(name, ext);

  const maxBytes = Math.round(limits.maxFileSizeMb * 1024 * 1024);
  if (file.size > maxBytes) {
    throw new ApiProblem(413, "file_too_large", `"${name}" is ${formatBytes(file.size)}. The limit is ${limits.maxFileSizeMb} MB per file.`);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length === 0) throw new ApiProblem(422, "empty_file", `"${name}" is empty.`);
  if (bytes.length > maxBytes) throw new ApiProblem(413, "file_too_large", `"${name}" is larger than the ${limits.maxFileSizeMb} MB per-file limit.`);

  // Image: extension, browser MIME and magic bytes must all agree.
  if (imageSpec) {
    const declaredMime = (file.type || "").toLowerCase();
    if (declaredMime && declaredMime !== imageSpec.mime && declaredMime !== "application/octet-stream") {
      throw new ApiProblem(415, "file_type_mismatch", `"${name}" has an extension that does not match its declared type (${declaredMime}).`);
    }
    if (!imageSpec.test(bytes)) {
      throw new ApiProblem(415, "file_type_mismatch", `"${name}" does not contain valid ${ext.toUpperCase()} image data. The extension and file content do not match.`);
    }
    if (!options.vision) {
      throw new ApiProblem(422, "vision_unsupported", "The configured AI model does not support image input. Remove the image or set LLM_MODEL to a vision-capable model on the server.");
    }
    return {
      name,
      size: bytes.length,
      kind: "image",
      mime: imageSpec.mime,
      dataUrl: `data:${imageSpec.mime};base64,${Buffer.from(bytes).toString("base64")}`,
    };
  }

  // PDF: extension + MIME (when given) + magic bytes.
  if (isPdf) {
    const declaredMime = (file.type || "").toLowerCase();
    if (declaredMime && declaredMime !== "application/pdf" && declaredMime !== "application/octet-stream") {
      throw new ApiProblem(415, "file_type_mismatch", `"${name}" has a .pdf extension but its declared type is ${declaredMime}.`);
    }
    if (!startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
      throw new ApiProblem(415, "file_type_mismatch", `"${name}" does not start with a PDF signature (%PDF-). The extension and content do not match.`);
    }
    const raw = await extractPdfText(bytes, name);
    return truncateResult(name, bytes.length, baseMime(ext), raw, limits.maxFileTextChars);
  }

  // DOCX: ZIP magic plus required OOXML parts.
  if (isDocx) {
    const declaredMime = (file.type || "").toLowerCase();
    if (declaredMime && declaredMime !== baseMime("docx") && declaredMime !== "application/zip" && declaredMime !== "application/octet-stream") {
      throw new ApiProblem(415, "file_type_mismatch", `"${name}" has a .docx extension but its declared type is ${declaredMime}.`);
    }
    const buffer = Buffer.from(bytes);
    const isZip = startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]);
    const hasWordPart = buffer.indexOf(Buffer.from("word/")) >= 0 || buffer.indexOf(Buffer.from("[Content_Types].xml")) >= 0;
    if (!isZip || !hasWordPart) {
      throw new ApiProblem(415, "file_type_mismatch", `"${name}" is not a valid DOCX document. The extension and content do not match.`);
    }
    const raw = await extractDocxText(bytes, name);
    return truncateResult(name, bytes.length, baseMime(ext), raw, limits.maxFileTextChars);
  }

  // Binary files: extract printable strings (like `strings`) and scan them. The file is never run.
  if (isBinary) {
    const strings = extractStrings(bytes);
    if (!strings) throw new ApiProblem(422, "no_strings", `No readable text was found inside "${name}".`);
    const result = truncateResult(name, bytes.length, "application/octet-stream", strings, limits.maxFileTextChars);
    return { ...result, text: `[Binary file. Showing printable strings only.]\n${result.text ?? ""}` };
  }

  // Text and source-code files: UTF-8 check catches binaries renamed to .txt etc.
  const raw = decodeTextFile(bytes, name, ext);
  return truncateResult(name, bytes.length, baseMime(ext), raw, limits.maxFileTextChars);
}

function truncateResult(name: string, size: number, mime: string, raw: string, maxChars: number): ProcessedFile {
  const normalized = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const chars = normalized.length;
  const truncated = chars > maxChars;
  const body = truncated ? normalized.slice(0, maxChars) : normalized;
  // Scan the FULL text (not just the part that fits) and put findings first.
  const scanBlock = formatScanBlock(scanForFlags(normalized));
  const text = scanBlock + body;
  const notice = truncated
    ? `Text truncated: showing the first ${maxChars.toLocaleString()} of ${chars.toLocaleString()} characters (file truncated).`
    : undefined;
  return { name, size, kind: "text", mime, text, truncated, notice, chars };
}

/** Validate the batch limits, then process every file. Nothing is stored on disk. */
export async function processUploadedFiles(files: File[], options: { vision: boolean }): Promise<ProcessedFile[]> {
  const limits = getLimits();
  if (files.length === 0) throw new ApiProblem(400, "no_files", "No files were received. Choose at least one file.");
  if (files.length > limits.maxFilesPerMessage) {
    throw new ApiProblem(400, "too_many_files", `You can attach up to ${limits.maxFilesPerMessage} files per message.`);
  }
  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  const maxTotalBytes = Math.round(limits.maxTotalUploadMb * 1024 * 1024);
  if (totalBytes > maxTotalBytes) {
    throw new ApiProblem(413, "files_too_large", `The attachments total ${formatBytes(totalBytes)}. The limit is ${limits.maxTotalUploadMb} MB per request.`);
  }
  const results: ProcessedFile[] = [];
  for (const file of files) {
    results.push(await processUploadedFile(file, options));
  }
  return results;
}

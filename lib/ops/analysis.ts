import { decodeUtf8Strict, fromBase32, fromBase64, isProbablyText, toHex } from "./encoding";

export interface FileTypeInfo {
  name: string;
  mime: string;
  description: string;
}

function startsWith(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) return false;
  for (let i = 0; i < signature.length; i++) if (bytes[offset + i] !== signature[i]) return false;
  return true;
}

function containsAscii(bytes: Uint8Array, needle: string, limit = 8192): boolean {
  const haystack = toHex(bytes.subarray(0, Math.min(bytes.length, limit)), "", false);
  const needleHex = toHex(new TextEncoder().encode(needle));
  return haystack.includes(needleHex);
}

/** Identify a file from its magic bytes (never from the file name alone). */
export function detectFileType(bytes: Uint8Array): FileTypeInfo | null {
  if (bytes.length === 0) return { name: "Empty file", mime: "application/x-empty", description: "The input has zero bytes." };
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { name: "PNG image", mime: "image/png", description: "Portable Network Graphics image." };
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return { name: "JPEG image", mime: "image/jpeg", description: "JPEG image (JFIF/EXIF)." };
  if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) || startsWith(bytes, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61])) return { name: "GIF image", mime: "image/gif", description: "Graphics Interchange Format image." };
  if (containsAscii(bytes.subarray(0, 12), "WEBP") && startsWith(bytes, [0x52, 0x49, 0x46, 0x46])) return { name: "WebP image", mime: "image/webp", description: "WebP image." };
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return { name: "PDF document", mime: "application/pdf", description: "Portable Document Format." };
  if (startsWith(bytes, [0x1f, 0x8b])) return { name: "Gzip data", mime: "application/gzip", description: "Gzip compressed stream." };
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) || startsWith(bytes, [0x50, 0x4b, 0x05, 0x06])) {
    if (containsAscii(bytes, "word/")) return { name: "DOCX document", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", description: "Microsoft Word OOXML document (ZIP container)." };
    if (containsAscii(bytes, "xl/")) return { name: "XLSX spreadsheet", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", description: "Microsoft Excel OOXML spreadsheet (ZIP container)." };
    if (containsAscii(bytes, "ppt/")) return { name: "PPTX presentation", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", description: "Microsoft PowerPoint OOXML presentation (ZIP container)." };
    return { name: "ZIP archive", mime: "application/zip", description: "ZIP archive (also used by JAR, APK and Office files)." };
  }
  if (startsWith(bytes, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])) return { name: "7-Zip archive", mime: "application/x-7z-compressed", description: "7z compressed archive." };
  if (startsWith(bytes, [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07])) return { name: "RAR archive", mime: "application/vnd.rar", description: "RAR compressed archive." };
  if (startsWith(bytes, [0x7f, 0x45, 0x4c, 0x46])) return { name: "ELF executable", mime: "application/x-executable", description: "ELF binary (Linux/Unix executable, object or shared library)." };
  if (startsWith(bytes, [0x4d, 0x5a])) return { name: "Windows PE executable", mime: "application/vnd.microsoft.portable-executable", description: "DOS/Windows executable (MZ header)." };
  if (startsWith(bytes, [0xca, 0xfe, 0xba, 0xbe])) return { name: "Java class file", mime: "application/java-vm", description: "Compiled Java bytecode." };
  if (startsWith(bytes, [0x53, 0x71, 0x6c, 0x69, 0x74, 0x65, 0x20, 0x66, 0x6f, 0x72, 0x6d, 0x61, 0x74, 0x20, 0x33, 0x00])) return { name: "SQLite database", mime: "application/vnd.sqlite3", description: "SQLite 3 database file." };
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return { name: "OLE2 compound file", mime: "application/x-ole-storage", description: "Legacy Microsoft Office document (.doc/.xls/.ppt) or MSI installer." };
  if (startsWith(bytes, [0x42, 0x4d])) return { name: "BMP image", mime: "image/bmp", description: "Windows bitmap image." };
  if (startsWith(bytes, [0x49, 0x49, 0x2a, 0x00]) || startsWith(bytes, [0x4d, 0x4d, 0x00, 0x2a])) return { name: "TIFF image", mime: "image/tiff", description: "Tagged Image File Format image." };
  if (startsWith(bytes, [0x49, 0x44, 0x33]) || startsWith(bytes, [0xff, 0xfb]) || startsWith(bytes, [0xff, 0xf3])) return { name: "MP3 audio", mime: "audio/mpeg", description: "MPEG audio layer 3." };
  if (containsAscii(bytes.subarray(0, 12), "ftyp")) return { name: "MP4/ISO media", mime: "video/mp4", description: "ISO Base Media file (MP4, MOV, M4A and related formats)." };
  if (containsAscii(bytes.subarray(0, 12), "WAVE")) return { name: "WAV audio", mime: "audio/wav", description: "Waveform audio." };
  if (startsWith(bytes, [0x4f, 0x67, 0x67, 0x53])) return { name: "Ogg media", mime: "application/ogg", description: "Ogg container (Vorbis, Opus, Theora)." };
  if (startsWith(bytes, [0x66, 0x4c, 0x61, 0x43])) return { name: "FLAC audio", mime: "audio/flac", description: "Free Lossless Audio Codec." };
  if (startsWith(bytes, [0x00, 0x61, 0x73, 0x6d])) return { name: "WebAssembly module", mime: "application/wasm", description: "WASM binary module." };
  if (startsWith(bytes, [0x00, 0x00, 0x01, 0x00])) return { name: "ICO icon", mime: "image/x-icon", description: "Windows icon file." };

  const text = decodeUtf8Strict(bytes);
  if (text !== null) {
    const sample = text.slice(0, 4096);
    const trimmed = sample.trimStart();
    if (trimmed.toLowerCase().startsWith("<!doctype html") || /^<html[\s>]/i.test(trimmed)) return { name: "HTML document", mime: "text/html", description: "HyperText Markup Language document." };
    if (trimmed.startsWith("<?xml")) return { name: "XML document", mime: "application/xml", description: "Extensible Markup Language document." };
    if (/^-----BEGIN [A-Z0-9 ]+-----/.test(trimmed)) return { name: "PEM data", mime: "application/x-pem-file", description: "Privacy-Enhanced Mail encoded key, certificate or request." };
    if (trimmed.startsWith("{\\rtf")) return { name: "RTF document", mime: "application/rtf", description: "Rich Text Format document." };
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        JSON.parse(text.length <= 2_000_000 ? text : sample);
        return { name: "JSON data", mime: "application/json", description: "JavaScript Object Notation document." };
      } catch {
        // Continue with generic text detection.
      }
    }
    if (isProbablyText(text)) return { name: "Text data", mime: "text/plain", description: "UTF-8 text (plain text, source code, logs, markup or configuration)." };
  }
  return null;
}

export interface ImageDimensions {
  format: string;
  width: number;
  height: number;
}

export function parseImageDimensions(bytes: Uint8Array): ImageDimensions | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) && bytes.length >= 24) {
    return { format: "PNG", width: view.getUint32(16, false), height: view.getUint32(20, false) };
  }
  if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38]) && bytes.length >= 10) {
    return { format: "GIF", width: view.getUint16(6, true), height: view.getUint16(8, true) };
  }
  if (startsWith(bytes, [0xff, 0xd8])) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = bytes[offset + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2;
        continue;
      }
      const length = view.getUint16(offset + 2, false);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { format: "JPEG", width: view.getUint16(offset + 7, false), height: view.getUint16(offset + 5, false) };
      }
      if (length < 2) break;
      offset += 2 + length;
    }
  }
  if (bytes.length >= 30 && startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && containsAscii(bytes.subarray(0, 12), "WEBP")) {
    const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
    if (chunk === "VP8X") return { format: "WebP", width: 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)), height: 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)) };
    if (chunk === "VP8 " && bytes.length >= 30) return { format: "WebP", width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
    if (chunk === "VP8L" && bytes.length >= 25) {
      const bits = view.getUint32(21, true);
      return { format: "WebP", width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
  }
  return null;
}

function printableRatio(bytes: Uint8Array): number {
  if (bytes.length === 0) return 0;
  const sample = bytes.subarray(0, Math.min(bytes.length, 4096));
  let printable = 0;
  for (const byte of sample) if (byte === 9 || byte === 10 || byte === 13 || (byte >= 32 && byte !== 127)) printable++;
  return printable / sample.length;
}

/** Auto-detect common encodings and suggest a Cyber Chef recipe. */
export function analyseMagic(bytes: Uint8Array): string {
  const lines: string[] = ["Magic analysis", "==============", ""];
  const suggestions: string[] = [];
  const add = (message: string) => lines.push(message);

  if (bytes.length === 0) {
    add("The input is empty. Enter some data in the Input panel and bake again.");
    return lines.join("\n");
  }

  const type = detectFileType(bytes);
  if (type) add(`File type: ${type.name} (${type.mime})`);
  const dims = parseImageDimensions(bytes);
  if (dims) add(`Dimensions: ${dims.width} x ${dims.height} (${dims.format})`);

  const strictText = decodeUtf8Strict(bytes);
  if (strictText === null) {
    add("The input is binary data, not valid UTF-8 text.");
    add("");
    const magic = toHex(bytes.subarray(0, Math.min(16, bytes.length)), " ");
    add(`First bytes: ${magic}${bytes.length > 16 ? " ..." : ""}`);
    if (startsWith(bytes, [0x1f, 0x8b])) suggestions.push("Gunzip");
    else if (startsWith(bytes, [0x50, 0x4b])) suggestions.push("Detect File Type", "Entropy");
    else suggestions.push("Detect File Type", "Entropy", "Strings");
    lines.push("", "Suggested recipe:", ...suggestions.map((s, i) => `  ${i + 1}. ${s}`));
    return lines.join("\n");
  }

  const trimmed = strictText.trim();
  add(`Input length: ${bytes.length.toLocaleString()} bytes of valid UTF-8 text`);
  add("");

  // JWT
  if (/^[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*$/.test(trimmed)) {
    add("Detected: JSON Web Token (JWT) with three Base64URL parts.");
    suggestions.push("JWT Decode");
  }
  // PEM
  else if (/^-----BEGIN [A-Z0-9 ]+-----/.test(trimmed)) {
    const label = /^-----BEGIN ([A-Z0-9 ]+)-----/.exec(trimmed)?.[1] ?? "PEM";
    add(`Detected: PEM block (${label}).`);
    suggestions.push(label.includes("CERTIFICATE") ? "Parse X.509 Certificate" : label.includes("PUBLIC KEY") ? "Public Key Fingerprint" : "PEM to Hex");
  }
  // JSON
  else if ((trimmed.startsWith("{") && trimmed.endsWith("}")) || (trimmed.startsWith("[") && trimmed.endsWith("]"))) {
    try {
      JSON.parse(trimmed);
      add("Detected: valid JSON.");
      suggestions.push("JSON Beautify", "JSON Minify");
    } catch {
      add("The text starts and ends like JSON, but it is not valid JSON.");
      suggestions.push("Regular expression", "Find / Replace");
    }
  }
  // URL-encoded
  else if (/%[0-9A-Fa-f]{2}/.test(trimmed) && !/\s/.test(trimmed.slice(0, 120))) {
    add("Detected: percent-encoded (URL-encoded) text.");
    suggestions.push("URL Decode");
  }
  // HTML entities
  else if (/&(#x?[0-9a-fA-F]+|[a-zA-Z]{2,8});/.test(trimmed)) {
    add("Detected: HTML entities.");
    suggestions.push("From HTML Entity");
  }
  // Escaped hex
  else if (/^(\\x[0-9a-fA-F]{2}){4,}$/.test(trimmed) || /^0x[0-9a-fA-F]{2}([\s,:-]?0x[0-9a-fA-F]{2})*$/i.test(trimmed)) {
    add("Detected: escaped hexadecimal bytes.");
    suggestions.push("From Hex");
  }
  // Plain hex
  else if (/^[0-9a-fA-F\s:,-]+$/.test(trimmed) && trimmed.replace(/[^0-9a-fA-F]/g, "").length >= 8 && trimmed.replace(/[^0-9a-fA-F]/g, "").length % 2 === 0) {
    const hexChars = trimmed.replace(/[^0-9a-fA-F]/g, "");
    add(`Detected: hexadecimal text (${hexChars.length / 2} bytes).`);
    suggestions.push("From Hex");
  }
  // Binary groups
  else if (/^[01\s]{8,}$/.test(trimmed) && trimmed.replace(/\s/g, "").length % 8 === 0) {
    add("Detected: binary digits grouped into bytes.");
    suggestions.push("From Binary");
  }
  // Base64 / Base64URL
  else if (/^[A-Za-z0-9+/_-]{8,}={0,2}$/.test(trimmed) && trimmed.length % 4 !== 1) {
    let decoded: Uint8Array | null = null;
    try {
      decoded = fromBase64(trimmed);
    } catch {
      decoded = null;
    }
    if (decoded && decoded.length > 0 && (printableRatio(decoded) > 0.92 || decodeUtf8Strict(decoded) !== null)) {
      add(`Detected: Base64-encoded data (decodes to ${decoded.length} bytes of readable data).`);
      suggestions.push("From Base64");
      const inner = decodeUtf8Strict(decoded);
      if (inner && /^[0-9a-fA-F\s]+$/.test(inner.trim()) && inner.replace(/\s/g, "").length >= 8) {
        add("The decoded text looks like hexadecimal. Decode it a second time.");
        suggestions.push("From Hex");
      } else if (inner && (inner.trim().startsWith("{") || inner.trim().startsWith("["))) {
        add("The decoded text looks like JSON. Beautify it after decoding.");
        suggestions.push("JSON Beautify");
      }
    }
  }
  // Base32
  if (suggestions.length === 0 && /^[A-Z2-7=\s]{8,}$/.test(trimmed) && trimmed.replace(/[=\s]/g, "").length % 8 !== 1) {
    try {
      const decoded = fromBase32(trimmed);
      if (decoded.length > 0 && decodeUtf8Strict(decoded) !== null) {
        add(`Detected: Base32-encoded data (decodes to ${decoded.length} bytes of readable text).`);
        suggestions.push("From Base32");
      }
    } catch {
      // Not Base32.
    }
  }
  // XML / HTML
  if (suggestions.length === 0 && /^<([a-zA-Z!?])/.test(trimmed)) {
    add(/^<!doctype html|^<html/i.test(trimmed) ? "Detected: HTML document." : "Detected: XML or HTML-like markup.");
    suggestions.push("XML Beautify", "XML Minify");
  }

  if (suggestions.length === 0) {
    const lines2 = trimmed.split(/\r?\n/).length;
    add(`No common encoding was detected. The text has ${lines2.toLocaleString()} line(s).`);
    add("If the text looks like shifted letters, try ROT13 (it is its own inverse). For unknown data, start with Entropy or Strings.");
    lines.push("", "Suggested recipe:", "  1. Entropy", "  2. Strings");
  } else {
    add("");
    add("Suggested recipe:");
    suggestions.forEach((s, i) => add(`  ${i + 1}. ${s}`));
    add("");
    add("Add these operations to the Recipe panel, then bake.");
  }
  return lines.join("\n");
}

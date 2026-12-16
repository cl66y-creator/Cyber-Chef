const encoder = new TextEncoder();

export function encodeUtf8(value: string): Uint8Array {
  return encoder.encode(value);
}

export function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

export function decodeUtf8Strict(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

export function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function fromBase64(text: string): Uint8Array {
  const clean = text.replace(/[^A-Za-z0-9+/=_-]/g, "").replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  if (!clean) return new Uint8Array(0);
  const padded = clean + "=".repeat((4 - (clean.length % 4)) % 4);
  if (/[^A-Za-z0-9+/=]/.test(padded) || padded.length % 4 !== 0) {
    throw new Error("Invalid Base64 input.");
  }
  let binary: string;
  try {
    binary = atob(padded);
  } catch {
    throw new Error("Invalid Base64 input.");
  }
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function base64UrlToBytes(text: string): Uint8Array {
  return fromBase64(text);
}

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function toBase32(bytes: Uint8Array, pad = true): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  if (pad) out += "=".repeat((8 - (out.length % 8)) % 8);
  return out;
}

export function fromBase32(text: string): Uint8Array {
  const clean = text.replace(/[\s-]/g, "").replace(/=+$/, "").toUpperCase();
  if (!clean) return new Uint8Array(0);
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) throw new Error(`Invalid Base32 character: "${char}".`);
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

export function toHex(bytes: Uint8Array, separator = "", uppercase = false): string {
  const parts: string[] = [];
  for (const byte of bytes) {
    const hex = byte.toString(16).padStart(2, "0");
    parts.push(uppercase ? hex.toUpperCase() : hex);
  }
  return parts.join(separator);
}

export function bytesFromHexLoose(text: string): Uint8Array {
  const cleaned = text
    .replace(/0x/gi, "")
    .replace(/\\x/gi, "")
    .replace(/[^0-9a-fA-F]/g, "");
  if (!cleaned) return new Uint8Array(0);
  if (cleaned.length % 2 !== 0) throw new Error("Hex input has an odd number of digits.");
  const out = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function fromHex(text: string): Uint8Array {
  const cleaned = text.replace(/0x/gi, " ").replace(/[^0-9a-fA-F]/g, "");
  if (!cleaned) throw new Error("No hexadecimal digits found.");
  if (cleaned.length % 2 !== 0) throw new Error("Hex input has an odd number of digits.");
  const out = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** Decode common backslash escapes in a user-supplied delimiter or pattern. */
export function decodeEscapes(text: string): string {
  return text
    .replace(/\\r\\n/g, "\r\n")
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\0/g, "\0")
    .replace(/\\x([0-9a-fA-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

/** Split a byte array on a literal byte sequence. Used by Fork in the engine. */
export function splitBytes(haystack: Uint8Array, needle: Uint8Array): Uint8Array[] {
  if (needle.length === 0) throw new Error("Delimiter cannot be empty.");
  const parts: Uint8Array[] = [];
  let start = 0;
  let i = 0;
  while (i <= haystack.length - needle.length) {
    let match = true;
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) {
        match = false;
        break;
      }
    }
    if (match) {
      parts.push(haystack.slice(start, i));
      i += needle.length;
      start = i;
    } else {
      i++;
    }
  }
  parts.push(haystack.slice(start));
  return parts;
}

export function isProbablyText(text: string): boolean {
  if (!text) return true;
  const sample = text.slice(0, 4000);
  let printable = 0;
  for (let i = 0; i < sample.length; i++) {
    const code = sample.charCodeAt(i);
    if (code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 127)) printable++;
  }
  return printable / sample.length > 0.92;
}

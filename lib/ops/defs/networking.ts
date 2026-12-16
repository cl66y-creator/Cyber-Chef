import { boolArg, numArg, strArg } from "../args";
import { detectFileType } from "../analysis";
import { bytesFromHexLoose, decodeUtf8, encodeUtf8, fromBase64, toBase64 } from "../encoding";
import { cssBeautify, cssMinify, jsBeautify, jsMinify, jsonBeautify, jsonMinify, xmlBeautify, xmlMinify } from "../formats";
import type { ArgValue, Operation } from "../types";

function textOp(fn: (text: string, args: Record<string, ArgValue>) => string): Operation["run"] {
  return (input, args) => encodeUtf8(fn(decodeUtf8(input), args));
}

/* --------------------------- Arithmetic / Logic --------------------------- */

function bytesForKey(key: string, format: string): Uint8Array {
  if (format === "Hex") return bytesFromHexLoose(key);
  if (format === "Base64") return fromBase64(key);
  return encodeUtf8(key);
}

function bitwiseOperation(name: "AND" | "OR" | "XOR", symbol: string, description: string): Operation {
  return {
    name: `Bitwise ${name}`,
    category: "Arithmetic / Logic",
    description,
    args: [
      { name: "key", label: "Key", type: "string", value: "", placeholder: "Byte or text key" },
      { name: "keyFormat", label: "Key format", type: "option", value: "Hex", options: ["Hex", "UTF-8", "Base64"] },
      { name: "output", label: "Output", type: "option", value: "Hex", options: ["Hex", "Raw bytes"] },
    ],
    run: (input, args) => {
      const key = bytesForKey(strArg(args, "key"), strArg(args, "keyFormat", "Hex"));
      if (key.length === 0) throw new Error(`Bitwise ${name} needs a non-empty key.`);
      const out = new Uint8Array(input.length);
      for (let i = 0; i < input.length; i++) {
        const k = key[i % key.length];
        out[i] = name === "AND" ? input[i] & k : name === "OR" ? input[i] | k : input[i] ^ k;
      }
      const text = strArg(args, "output", "Hex") === "Raw bytes" ? null : bytesToHexText(out);
      return text === null ? out : encodeUtf8(text);
    },
  };
}

function bytesToHexText(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/* ------------------------------- Networking ------------------------------- */

function parseUri(text: string): string {
  const raw = text.trim();
  if (!raw) throw new Error("Parse URI needs a URI in the input.");
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    try {
      url = new URL(`http://${raw}`);
    } catch {
      throw new Error("That does not look like a valid URI. Example: https://example.com:8443/path?x=1#top");
    }
  }
  const lines: string[] = [
    `Original:  ${raw}`,
    `Scheme:    ${url.protocol.replace(/:$/, "")}`,
    `Authority: ${url.host}`,
    `Hostname:  ${url.hostname}`,
    `Port:      ${url.port || "(default for scheme)"}`,
    `Path:      ${url.pathname}`,
    `Query:     ${url.search || "(none)"}`,
    `Fragment:  ${url.hash || "(none)"}`,
    `Username:  ${url.username || "(none)"}`,
    `Password:  ${url.password ? "(present, hidden)" : "(none)"}`,
  ];
  const params = Array.from(url.searchParams.entries());
  if (params.length > 0) {
    lines.push("", "Query parameters:");
    params.forEach(([key, value]) => lines.push(`  ${key} = ${value}`));
  }
  return lines.join("\n");
}

function defangUrl(text: string): string {
  return text.replace(/\bhttps?:\/\/[^\s<>"']+/gi, (match) =>
    match
      .replace(/^https/i, "hxxps")
      .replace(/^http/i, "hxxp")
      .replace(/:\/\//g, "[://]")
      .replace(/\./g, "[.]")
      .replace(/@/g, "[@]"),
  );
}

function fang(text: string): string {
  return text
    .replace(/hxxps/gi, "https")
    .replace(/hxxp/gi, "http")
    .replace(/\[:\/\/\]/g, "://")
    .replace(/\(:\/\/\)/g, "://")
    .replace(/\[\.\]/g, ".")
    .replace(/\(\.\)/g, ".")
    .replace(/\{\.\}/g, ".")
    .replace(/\[@\]/g, "@")
    .replace(/\(@\)/g, "@")
    .replace(/\[:\]/g, ":");
}

function defangIp(text: string): string {
  return text.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, (ip) => {
    const parts = ip.split(".");
    if (parts.some((part) => Number(part) > 255)) return ip;
    return parts.join("[.]");
  });
}

function parseCidr(text: string): string {
  const match = /^\s*(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})\s*$/.exec(text);
  if (!match) throw new Error("Expected IPv4 CIDR notation, for example 192.168.1.0/24.");
  const octets = match.slice(1, 5).map((part) => Number(part));
  if (octets.some((octet) => octet > 255)) throw new Error("IPv4 octets must be between 0 and 255.");
  const prefix = Number(match[5]);
  if (prefix > 32) throw new Error("CIDR prefix length must be between 0 and 32.");
  const ip = (BigInt(octets[0]) << 24n) | (BigInt(octets[1]) << 16n) | (BigInt(octets[2]) << 8n) | BigInt(octets[3]);
  const all = (1n << 32n) - 1n;
  const hostMask = prefix === 0 ? all : (1n << BigInt(32 - prefix)) - 1n;
  const network = ip & (all ^ hostMask);
  const broadcast = network | hostMask;
  const total = 1n << BigInt(32 - prefix);
  const usable = prefix >= 31 ? total : total > 2n ? total - 2n : 0n;
  const firstHost = prefix >= 31 ? network : network + 1n;
  const lastHost = prefix >= 31 ? broadcast : broadcast - 1n;
  const toIp = (value: bigint) => [24n, 16n, 8n, 0n].map((shift) => ((value >> shift) & 255n).toString()).join(".");
  const lines = [
    `Input:            ${match[1]}.${match[2]}.${match[3]}.${match[4]}/${prefix}`,
    `Network address:  ${toIp(network)}/${prefix}`,
    `Subnet mask:      ${toIp(all ^ hostMask)}`,
    `Wildcard mask:    ${toIp(hostMask)}`,
    `Broadcast:        ${toIp(broadcast)}`,
    `First usable host:${prefix >= 32 ? " (none)" : ` ${toIp(firstHost)}`}`,
    `Last usable host: ${prefix >= 32 ? "(none)" : toIp(lastHost)}`,
    `Total addresses:  ${total.toString()}`,
    `Usable hosts:     ${usable.toString()}`,
    `Address class:    ${octets[0] < 128 ? "A" : octets[0] < 192 ? "B" : octets[0] < 224 ? "C" : octets[0] < 240 ? "D (multicast)" : "E (reserved)"}`,
    `Scope:            ${network === 0n ? "this network" : network === ((10n << 24n)) || (ip >= 0x0a000000n && ip <= 0x0affffffn) || (ip >= 0xac100000n && ip <= 0xac1fffffn) || (ip >= 0xc0a80000n && ip <= 0xc0a8ffffn) ? "private (RFC 1918)" : network === 0x7f000000n ? "loopback" : ip >= 0xa9fe0000n && ip <= 0xa9feffffn ? "link-local" : "public"}`,
  ];
  return lines.join("\n");
}

/* -------------------------------- Code tidy ------------------------------- */

/* -------------------------------- Multimedia ------------------------------ */

function imageMime(input: Uint8Array): string | null {
  const type = detectFileType(input);
  if (type && type.mime.startsWith("image/")) return type.mime;
  const text = decodeUtf8(input).trimStart();
  if (/^(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(text)) return "image/svg+xml";
  return null;
}

function pngChunks(input: Uint8Array): string {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (input.length < 8 || !signature.every((byte, i) => input[i] === byte)) throw new Error("Input is not a PNG file (bad signature).");
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  const lines: string[] = ["PNG chunk analysis", "===================", "Offset    Length  Type  Details"];
  let offset = 8;
  let count = 0;
  while (offset + 12 <= input.length && count < 2000) {
    const length = view.getUint32(offset, false);
    const type = String.fromCharCode(input[offset + 4], input[offset + 5], input[offset + 6], input[offset + 7]);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > input.length) {
      lines.push(`${offset.toString(16).padStart(8, "0")}  ${String(length).padStart(6)}  ${type}  (truncated chunk)`);
      break;
    }
    let detail = "";
    if (type === "IHDR" && length >= 13) {
      const width = view.getUint32(dataStart, false);
      const height = view.getUint32(dataStart + 4, false);
      const bitDepth = input[dataStart + 8];
      const colorType = input[dataStart + 9];
      const colorNames: Record<number, string> = { 0: "grayscale", 2: "truecolor", 3: "indexed", 4: "grayscale+alpha", 6: "truecolor+alpha" };
      detail = `${width}x${height}, ${bitDepth}-bit, ${colorNames[colorType] ?? `color type ${colorType}`}, interlace ${input[dataStart + 12]}`;
    } else if (type === "tEXt" && length > 1) {
      const raw = new TextDecoder("latin1").decode(input.subarray(dataStart, dataEnd));
      detail = raw.length > 100 ? `${raw.slice(0, 100)}...` : raw;
    } else if (type === "pHYs" && length >= 9) {
      detail = `${view.getUint32(dataStart, false)} x ${view.getUint32(dataStart + 4, false)} pixels per unit (unit ${input[dataStart + 8]})`;
    } else if (type === "tIME" && length >= 7) {
      const year = view.getUint16(dataStart, false);
      detail = `${year}-${String(input[dataStart + 2]).padStart(2, "0")}-${String(input[dataStart + 3]).padStart(2, "0")} ${String(input[dataStart + 4]).padStart(2, "0")}:${String(input[dataStart + 5]).padStart(2, "0")}:${String(input[dataStart + 6]).padStart(2, "0")} UTC`;
    } else if (type === "IEND") {
      detail = "end of PNG";
    }
    lines.push(`${offset.toString(16).padStart(8, "0")}  ${String(length).padStart(6)}  ${type}  ${detail}`.trimEnd());
    offset = dataEnd + 4;
    count++;
  }
  lines.push("", `Chunks listed: ${count}`, "Note: chunk CRCs are listed by length but are not verified by this operation.");
  return lines.join("\n");
}

export const networkingOperations: Operation[] = [
  bitwiseOperation("AND", "&", "Combine each input byte with a repeating key byte using bitwise AND."),
  bitwiseOperation("OR", "|", "Combine each input byte with a repeating key byte using bitwise OR."),
  bitwiseOperation("XOR", "^", "Combine each input byte with a repeating key byte using bitwise XOR."),
  {
    name: "Bitwise NOT",
    category: "Arithmetic / Logic",
    description: "Invert every bit of every input byte (one's complement).",
    args: [{ name: "output", label: "Output", type: "option", value: "Hex", options: ["Hex", "Raw bytes"] }],
    run: (input, args) => {
      const out = new Uint8Array(input.length);
      for (let i = 0; i < input.length; i++) out[i] = ~input[i] & 0xff;
      if (strArg(args, "output", "Hex") === "Raw bytes") return out;
      return encodeUtf8(bytesToHexText(out));
    },
  },
  {
    name: "Parse URI",
    category: "Networking",
    description: "Break a URI or URL into scheme, host, port, path, query parameters and fragment.",
    args: [],
    run: textOp((text) => parseUri(text)),
  },
  {
    name: "Defang URL",
    category: "Networking",
    description: "Make URLs safe to share in reports and emails: hxxp, [://], [.] and [@].",
    args: [],
    run: textOp((text) => defangUrl(text)),
  },
  {
    name: "Defang IP",
    category: "Networking",
    description: "Replace the dots in IPv4 addresses with [.] so they cannot be clicked or auto-linked.",
    args: [],
    run: textOp((text) => defangIp(text)),
  },
  {
    name: "Fang URL / IP",
    category: "Networking",
    description: "Reverse defanging: hxxp -> http, [.] -> . and [@] -> @.",
    args: [],
    run: textOp((text) => fang(text)),
  },
  {
    name: "Parse IPv4 CIDR",
    category: "Networking",
    description: "Calculate network, subnet mask, broadcast, usable host range and host count from IPv4 CIDR notation.",
    args: [],
    run: textOp((text) => parseCidr(text)),
  },
  {
    name: "JSON Beautify",
    category: "Code tidy",
    description: "Pretty-print JSON with indentation. Fails with a clear message if the JSON is not valid.",
    args: [{ name: "indent", label: "Indent spaces", type: "number", value: 2 }],
    run: textOp((text, args) => jsonBeautify(text, numArg(args, "indent", 2))),
  },
  {
    name: "JSON Minify",
    category: "Code tidy",
    description: "Remove all unnecessary whitespace from JSON.",
    args: [],
    run: textOp((text) => jsonMinify(text)),
  },
  {
    name: "XML Beautify",
    category: "Code tidy",
    description: "Indent XML/HTML tags. Text nodes and CDATA stay intact; malformed markup is formatted as best as possible.",
    args: [{ name: "indent", label: "Indent spaces", type: "number", value: 2 }],
    run: textOp((text, args) => xmlBeautify(text, " ".repeat(Math.max(1, Math.min(8, numArg(args, "indent", 2)))))),
  },
  {
    name: "XML Minify",
    category: "Code tidy",
    description: "Remove comments and whitespace between XML tags.",
    args: [],
    run: textOp((text) => xmlMinify(text)),
  },
  {
    name: "CSS Beautify",
    category: "Code tidy",
    description: "Indent CSS rules and declarations. Strings and comments are preserved.",
    args: [{ name: "indent", label: "Indent spaces", type: "number", value: 2 }],
    run: textOp((text, args) => cssBeautify(text, " ".repeat(Math.max(1, Math.min(8, numArg(args, "indent", 2)))))),
  },
  {
    name: "CSS Minify",
    category: "Code tidy",
    description: "Remove CSS comments and unnecessary whitespace while keeping strings intact.",
    args: [],
    run: textOp((text) => cssMinify(text)),
  },
  {
    name: "JavaScript Beautify",
    category: "Code tidy",
    description: "Indent JavaScript with a token-aware formatter. Strings, template literals, regex literals and comments are not altered.",
    args: [{ name: "indent", label: "Indent spaces", type: "number", value: 2 }],
    run: textOp((text, args) => jsBeautify(text, " ".repeat(Math.max(1, Math.min(8, numArg(args, "indent", 2)))))),
  },
  {
    name: "JavaScript Minify",
    category: "Code tidy",
    description: "Remove JavaScript comments and extra whitespace. This is a safe whitespace minifier, not a variable-renaming optimizer.",
    args: [],
    run: textOp((text) => jsMinify(text)),
  },
  {
    name: "Image to Data URI",
    category: "Multimedia",
    description: "Encode a PNG, JPEG, GIF, WebP, BMP, ICO or SVG image as a data URI, HTML img tag, CSS background or Markdown image.",
    args: [{ name: "format", label: "Output format", type: "option", value: "Data URI", options: ["Data URI", "HTML img tag", "CSS background", "Markdown"] }],
    run: (input, args) => {
      const mime = imageMime(input);
      if (!mime) throw new Error("Input is not a supported image (PNG, JPEG, GIF, WebP, BMP, ICO or SVG).");
      const uri = `data:${mime};base64,${toBase64(input)}`;
      const format = strArg(args, "format", "Data URI");
      if (format === "HTML img tag") return encodeUtf8(`<img src="${uri}" alt="image">`);
      if (format === "CSS background") return encodeUtf8(`background-image: url("${uri}");`);
      if (format === "Markdown") return encodeUtf8(`![image](${uri})`);
      return encodeUtf8(uri);
    },
  },
  {
    name: "Parse PNG Chunks",
    category: "Multimedia",
    description: "List the chunks in a PNG file (IHDR, tEXt, pHYs, IDAT, IEND and more) with offsets and details.",
    args: [],
    run: (input) => encodeUtf8(pngChunks(input)),
  },
];

void boolArg;

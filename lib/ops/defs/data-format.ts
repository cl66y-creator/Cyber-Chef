import { boolArg, strArg } from "../args";
import {
  decodeUtf8,
  encodeUtf8,
  fromBase32,
  fromBase64,
  fromHex,
  toBase32,
  toBase64,
  toHex,
} from "../encoding";
import { hexDump } from "../../engine";
import type { ArgValue, Operation } from "../types";

function textOp(fn: (text: string, args: Record<string, ArgValue>) => string): Operation["run"] {
  return (input, args) => encodeUtf8(fn(decodeUtf8(input), args));
}

const HEX_SEPARATORS: Record<string, string> = {
  None: "",
  Space: " ",
  Colon: ":",
  Comma: ",",
  "0x prefixed": "0x",
};

const HTML_NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
  copy: "\u00a9",
  reg: "\u00ae",
  trade: "\u2122",
  hellip: "\u2026",
  mdash: "\u2014",
  ndash: "\u2013",
  lsquo: "\u2018",
  rsquo: "\u2019",
  ldquo: "\u201c",
  rdquo: "\u201d",
  bull: "\u2022",
  euro: "\u20ac",
  pound: "\u00a3",
  yen: "\u00a5",
};

function fromHexdump(text: string): Uint8Array {
  const out: number[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    // Skip a bare final offset line (for example "00000020").
    if (/^\s*(?:0x)?[0-9a-fA-F]{6,16}:?\s*$/.test(line)) continue;
    let body = line.replace(/^\s*(?:0x)?[0-9a-fA-F]{6,16}\s*[:|]?\s+/, "");
    const bar = body.indexOf("|");
    if (bar >= 0) body = body.slice(0, bar);
    // Handle both "48 65 6c" and "4865 6c6c" styles.
    const tokens = body.match(/0x[0-9a-fA-F]{1,2}|[0-9a-fA-F]+/g) ?? [];
    for (const token of tokens) {
      const hex = token.replace(/^0x/i, "");
      if (hex.length === 1) {
        out.push(parseInt(hex, 16));
      } else if (hex.length % 2 === 0) {
        for (let i = 0; i < hex.length; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
      } else {
        // Odd-length token: treat as individual nibbles only if it is the whole line's data.
        for (const ch of hex) out.push(parseInt(ch, 16));
      }
    }
  }
  return new Uint8Array(out);
}

export const dataFormatOperations: Operation[] = [
  {
    name: "To Base64",
    category: "Data format",
    description: "Encode raw bytes as a Base64 string. Choose URL-safe Base64 for tokens and file names.",
    args: [{ name: "urlSafe", label: "URL-safe alphabet (- and _)", type: "boolean", value: false }],
    run: (input, args) => {
      let out = toBase64(input);
      if (boolArg(args, "urlSafe")) out = out.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      return encodeUtf8(out);
    },
  },
  {
    name: "From Base64",
    category: "Data format",
    description: "Decode Base64 back to raw bytes. Standard and URL-safe alphabets are both accepted.",
    args: [],
    run: (input) => fromBase64(decodeUtf8(input)),
  },
  {
    name: "To Base32",
    category: "Data format",
    description: "Encode raw bytes with RFC 4648 Base32 (A-Z and 2-7).",
    args: [{ name: "pad", label: "Pad output with =", type: "boolean", value: true }],
    run: (input, args) => encodeUtf8(toBase32(input, boolArg(args, "pad", true))),
  },
  {
    name: "From Base32",
    category: "Data format",
    description: "Decode RFC 4648 Base32 text back to raw bytes.",
    args: [],
    run: (input) => fromBase32(decodeUtf8(input)),
  },
  {
    name: "To Hex",
    category: "Data format",
    description: "Encode raw bytes as hexadecimal digits, with an optional delimiter and upper-case output.",
    args: [
      { name: "delimiter", label: "Delimiter", type: "option", value: "None", options: ["None", "Space", "Colon", "Comma", "0x prefixed"] },
      { name: "uppercase", label: "Upper case", type: "boolean", value: false },
    ],
    run: (input, args) => {
      const kind = strArg(args, "delimiter", "None");
      const sep = HEX_SEPARATORS[kind] ?? "";
      const upper = boolArg(args, "uppercase");
      const text = kind === "0x prefixed" ? `0x${toHex(input, " 0x", upper)}` : toHex(input, sep, upper);
      return encodeUtf8(text);
    },
  },
  {
    name: "From Hex",
    category: "Data format",
    description: "Decode hexadecimal text back to raw bytes. Spaces, colons, commas and 0x prefixes are ignored.",
    args: [],
    run: (input) => fromHex(decodeUtf8(input)),
  },
  {
    name: "To Hexdump",
    category: "Data format",
    description: "Render raw bytes as a classic hex dump with offsets, hexadecimal columns and an ASCII column.",
    args: [],
    run: (input) => encodeUtf8(hexDump(input)),
  },
  {
    name: "From Hexdump",
    category: "Data format",
    description: "Extract raw bytes from a hex dump (xxd, hexdump -C or Cyber Chef output).",
    args: [],
    run: (input) => {
      const bytes = fromHexdump(decodeUtf8(input));
      if (bytes.length === 0) throw new Error("No hexadecimal bytes were found in this hexdump.");
      return bytes;
    },
  },
  {
    name: "To Binary",
    category: "Data format",
    description: "Show each byte as eight binary digits separated by spaces.",
    args: [],
    run: (input) => encodeUtf8(Array.from(input, (byte) => byte.toString(2).padStart(8, "0")).join(" ")),
  },
  {
    name: "From Binary",
    category: "Data format",
    description: "Decode groups of eight binary digits (0 and 1) back to raw bytes.",
    args: [],
    run: (input) => {
      const clean = decodeUtf8(input).replace(/[^01]/g, "");
      if (!clean) throw new Error("No binary digits found.");
      if (clean.length % 8 !== 0) throw new Error("Binary input must contain complete groups of 8 bits.");
      const out = new Uint8Array(clean.length / 8);
      for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 8, i * 8 + 8), 2);
      return out;
    },
  },
  {
    name: "To Decimal",
    category: "Data format",
    description: "Show each byte as a decimal number from 0 to 255.",
    args: [],
    run: (input) => encodeUtf8(Array.from(input).join(" ")),
  },
  {
    name: "From Decimal",
    category: "Data format",
    description: "Decode decimal byte values (0-255), separated by spaces, commas or new lines.",
    args: [],
    run: (input) => {
      const tokens = decodeUtf8(input).trim().split(/[\s,;]+/).filter(Boolean);
      if (tokens.length === 0) throw new Error("No decimal byte values found.");
      const out = new Uint8Array(tokens.length);
      tokens.forEach((token, index) => {
        const n = Number(token);
        if (!Number.isInteger(n) || n < 0 || n > 255) throw new Error(`"${token}" is not a byte value (0-255).`);
        out[index] = n;
      });
      return out;
    },
  },
  {
    name: "To Octal",
    category: "Data format",
    description: "Show each byte as a three-digit octal number.",
    args: [],
    run: (input) => encodeUtf8(Array.from(input, (byte) => byte.toString(8).padStart(3, "0")).join(" ")),
  },
  {
    name: "From Octal",
    category: "Data format",
    description: "Decode octal byte values (000-377), separated by spaces, commas or new lines.",
    args: [],
    run: (input) => {
      const tokens = decodeUtf8(input).trim().split(/[\s,;]+/).filter(Boolean);
      if (tokens.length === 0) throw new Error("No octal byte values found.");
      const out = new Uint8Array(tokens.length);
      tokens.forEach((token, index) => {
        if (!/^[0-7]{1,3}$/.test(token)) throw new Error(`"${token}" is not a valid octal byte.`);
        const n = parseInt(token, 8);
        if (n > 255) throw new Error(`"${token}" is larger than 377 octal.`);
        out[index] = n;
      });
      return out;
    },
  },
  {
    name: "To HTML Entity",
    category: "Data format",
    description: "Replace characters with HTML entities. By default only markup characters and non-ASCII characters are escaped.",
    args: [{ name: "allChars", label: "Convert every character", type: "boolean", value: false }],
    run: textOp((text, args) => {
      if (boolArg(args, "allChars")) {
        return Array.from(text, (ch) => `&#x${(ch.codePointAt(0) ?? 0).toString(16).toUpperCase()};`).join("");
      }
      return Array.from(text, (ch) => {
        const code = ch.codePointAt(0) ?? 0;
        if (ch === "&") return "&amp;";
        if (ch === "<") return "&lt;";
        if (ch === ">") return "&gt;";
        if (ch === '"') return "&quot;";
        if (ch === "'") return "&#39;";
        if (code > 126) return `&#x${code.toString(16).toUpperCase()};`;
        return ch;
      }).join("");
    }),
  },
  {
    name: "From HTML Entity",
    category: "Data format",
    description: "Decode named and numeric HTML entities (for example &amp;, &#65; and &#x41;).",
    args: [],
    run: textOp((text) =>
      text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z][a-zA-Z0-9]{1,31});/g, (whole, body: string) => {
        if (body.startsWith("#x") || body.startsWith("#X")) {
          const code = parseInt(body.slice(2), 16);
          return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
        }
        if (body.startsWith("#")) {
          const code = parseInt(body.slice(1), 10);
          return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
        }
        return HTML_NAMED[body] ?? HTML_NAMED[body.toLowerCase()] ?? whole;
      }),
    ),
  },
  {
    name: "URL Encode",
    category: "Data format",
    description: "Percent-encode text for use in a URL. Component mode encodes /, ? and &; full URI mode keeps URL separators.",
    args: [
      {
        name: "mode",
        label: "Mode",
        type: "option",
        value: "Component",
        options: ["Component", "Full URI", "Strict (RFC 3986)"],
      },
    ],
    run: textOp((text, args) => {
      const mode = strArg(args, "mode", "Component");
      if (mode === "Full URI") return encodeURI(text);
      const encoded = encodeURIComponent(text);
      return mode === "Strict (RFC 3986)" ? encoded.replace(/[!'()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`) : encoded;
    }),
  },
  {
    name: "URL Decode",
    category: "Data format",
    description: "Decode percent-encoded text. Invalid escape sequences are left as they are, so partial URLs still decode.",
    args: [{ name: "plusAsSpace", label: "Treat + as a space", type: "boolean", value: true }],
    run: textOp((text, args) => {
      const prepared = boolArg(args, "plusAsSpace", true) ? text.replace(/\+/g, " ") : text;
      try {
        return decodeURIComponent(prepared);
      } catch {
        return prepared.replace(/(?:%[0-9A-Fa-f]{2})+/g, (sequence) => {
          const bytes = new Uint8Array(sequence.length / 3);
          for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(sequence.slice(i * 3 + 1, i * 3 + 3), 16);
          return decodeUtf8(bytes);
        });
      }
    }),
  },
  {
    name: "To Charcode",
    category: "Data format",
    description: "Show the Unicode code point of each character as decimal or hexadecimal numbers.",
    args: [
      { name: "delimiter", label: "Delimiter", type: "option", value: "Space", options: ["Space", "Comma", "Line feed", "Nothing"] },
      { name: "base", label: "Base", type: "option", value: "Decimal", options: ["Decimal", "Hex", "Hex (0x)"] },
    ],
    run: textOp((text, args) => {
      const delimiter = strArg(args, "delimiter", "Space");
      const sep = delimiter === "Comma" ? "," : delimiter === "Line feed" ? "\n" : delimiter === "Nothing" ? "" : " ";
      const base = strArg(args, "base", "Decimal");
      return Array.from(text, (ch) => {
        const code = ch.codePointAt(0) ?? 0;
        if (base === "Hex") return code.toString(16);
        if (base === "Hex (0x)") return `0x${code.toString(16)}`;
        return String(code);
      }).join(sep);
    }),
  },
  {
    name: "From Charcode",
    category: "Data format",
    description: "Turn decimal or hexadecimal numbers into their Unicode characters.",
    args: [
      { name: "base", label: "Base", type: "option", value: "Decimal", options: ["Decimal", "Hex", "Hex (0x)", "Auto"] },
    ],
    run: textOp((text, args) => {
      const base = strArg(args, "base", "Decimal");
      const tokens = text.match(/0x[0-9a-fA-F]+|[0-9a-fA-F]+/g) ?? [];
      if (tokens.length === 0) throw new Error("No character codes found.");
      return tokens
        .map((token) => {
          let value: number;
          if (token.toLowerCase().startsWith("0x")) value = parseInt(token.slice(2), 16);
          else if (base === "Hex" || base === "Hex (0x)" || (base === "Auto" && /[a-fA-F]/.test(token))) value = parseInt(token, 16);
          else value = parseInt(token, 10);
          if (!Number.isFinite(value) || value < 0 || value > 0x10ffff) throw new Error(`Invalid character code: "${token}".`);
          return String.fromCodePoint(value);
        })
        .join("");
    }),
  },
];


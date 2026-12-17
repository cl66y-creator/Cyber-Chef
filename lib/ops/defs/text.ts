import { boolArg, numArg, strArg } from "../args";
import { analyseMagic, detectFileType, parseImageDimensions } from "../analysis";
import { decodeEscapes, decodeUtf8, encodeUtf8, toHex } from "../encoding";
import { digestBytes, md5Bytes } from "../hash";
import type { ArgValue, Operation } from "../types";

function textOp(fn: (text: string, args: Record<string, ArgValue>) => string): Operation["run"] {
  return (input, args) => encodeUtf8(fn(decodeUtf8(input), args));
}

/* -------------------------------- Language -------------------------------- */

function splitWords(text: string): string[] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function toCamelCase(text: string): string {
  return splitWords(text)
    .map((word, index) => (index === 0 ? word.toLowerCase() : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()))
    .join("");
}

/* ----------------------------- Extractors --------------------------------- */

function uniqueStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    if (!seen.has(value)) {
      seen.add(value);
      out.push(value);
    }
  }
  return out;
}

function extractIPv4(text: string): string[] {
  const found = text.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) ?? [];
  return found.filter((ip) => ip.split(".").every((part) => Number(part) <= 255));
}

function validIPv6(candidate: string): boolean {
  if (!candidate.includes(":")) return false;
  if ((candidate.match(/::/g) ?? []).length > 1) return false;
  const [left, right] = candidate.split("::");
  const leftGroups = left ? left.split(":") : [];
  const rightGroups = right !== undefined && right !== "" ? right.split(":") : [];
  const groups = [...leftGroups, ...rightGroups];
  if (groups.some((group) => !/^[0-9a-fA-F]{1,4}$/.test(group))) return false;
  if (candidate.includes("::")) return groups.length < 8;
  return groups.length === 8;
}

function extractIPv6(text: string): string[] {
  // Strip IPv4 addresses and timestamps first so their colons are not matched.
  const candidates = text.match(/[0-9A-Fa-f]{0,4}(?::[0-9A-Fa-f]{0,4}){2,7}/g) ?? [];
  return candidates.filter((candidate) => {
    const colonCount = (candidate.match(/:/g) ?? []).length;
    const looksLikeTime = !candidate.includes("::") && !/[a-fA-F]/.test(candidate) && colonCount <= 2;
    const hasIPv4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(candidate);
    return !looksLikeTime && !hasIPv4 && validIPv6(candidate);
  });
}

function extractUrls(text: string): string[] {
  const found = text.match(/\bhttps?:\/\/[^\s<>"'`]+/gi) ?? [];
  return found.map((raw) => {
    let url = raw.replace(/[.,;:!?]+$/, "");
    while (url.endsWith(")") && (url.match(/\(/g)?.length ?? 0) < (url.match(/\)/g)?.length ?? 0)) url = url.slice(0, -1);
    while (url.endsWith("]") && (url.match(/\[/g)?.length ?? 0) < (url.match(/\]/g)?.length ?? 0)) url = url.slice(0, -1);
    return url;
  });
}

function extractEmails(text: string): string[] {
  return text.match(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,63}\b/g) ?? [];
}

interface DomainMatch {
  domain: string;
  index: number;
}

function extractDomainMatches(text: string): DomainMatch[] {
  const regex = /\b(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[A-Za-z]{2,63}\b/g;
  const matches: DomainMatch[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const before = match.index > 0 ? text[match.index - 1] : "";
    const after = text[match.index + match[0].length] ?? "";
    // Skip e-mail domains and dotted version-like strings that are part of a larger token.
    if (before === "@" || before === "." || before === "-" || after === "@") continue;
    matches.push({ domain: match[0], index: match.index });
  }
  return matches;
}

function hashKind(hash: string): string {
  if (hash.startsWith("$2")) return "bcrypt";
  switch (hash.length) {
    case 32:
      return "MD5";
    case 40:
      return "SHA-1";
    case 56:
      return "SHA-224";
    case 64:
      return "SHA-256";
    case 96:
      return "SHA-384";
    case 128:
      return "SHA-512";
    default:
      return "hash";
  }
}

function extractHashes(text: string): string[] {
  return text.match(/\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}\b|\b(?:[a-fA-F0-9]{128}|[a-fA-F0-9]{96}|[a-fA-F0-9]{64}|[a-fA-F0-9]{56}|[a-fA-F0-9]{40}|[a-fA-F0-9]{32})\b/g) ?? [];
}

function extractCves(text: string): string[] {
  return (text.match(/\bCVE-\d{4}-\d{4,7}\b/gi) ?? []).map((cve) => cve.toUpperCase());
}

function formatList(title: string, items: string[]): string {
  return [`${title} (${items.length})`, ...items.map((item) => `  ${item}`)].join("\n");
}

/* -------------------------------- Entropy --------------------------------- */

interface EntropyResult {
  entropy: number;
  unique: number;
  counts: Array<{ byte: number; count: number }>;
}

function calculateEntropy(bytes: Uint8Array): EntropyResult {
  const counts = new Map<number, number>();
  for (const byte of bytes) counts.set(byte, (counts.get(byte) ?? 0) + 1);
  let entropy = 0;
  for (const count of counts.values()) {
    const p = count / bytes.length;
    entropy -= p * Math.log2(p);
  }
  const sorted = Array.from(counts.entries())
    .map(([byte, count]) => ({ byte, count }))
    .sort((a, b) => b.count - a.count || a.byte - b.byte);
  return { entropy, unique: counts.size, counts: sorted };
}

function byteLabel(byte: number): string {
  if (byte === 10) return "'\\n'";
  if (byte === 13) return "'\\r'";
  if (byte === 9) return "'\\t'";
  if (byte >= 32 && byte <= 126) return `'${String.fromCharCode(byte)}'`;
  return `0x${byte.toString(16).padStart(2, "0")}`;
}

/* ------------------------------- Date / Time ------------------------------ */

function formatDateDetails(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const start = Date.UTC(date.getUTCFullYear(), 0, 1);
  const dayOfYear = Math.floor((date.getTime() - start) / 86_400_000) + 1;
  const leap = (date.getUTCFullYear() % 4 === 0 && date.getUTCFullYear() % 100 !== 0) || date.getUTCFullYear() % 400 === 0;
  return [
    `ISO 8601 (UTC):   ${date.toISOString()}`,
    `UTC:              ${date.toUTCString()}`,
    `Local time:       ${date.toLocaleString()} (${Intl.DateTimeFormat().resolvedOptions().timeZone})`,
    `UNIX seconds:     ${Math.floor(date.getTime() / 1000)}`,
    `UNIX milliseconds:${date.getTime()}`,
    `Day of week:      ${days[date.getUTCDay()]}`,
    `Day of year:      ${dayOfYear} (UTC)`,
    `Leap year:        ${leap ? "yes" : "no"}`,
    `Components (UTC): ${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`,
  ].join("\n");
}

function parseDateInput(text: string): Date {
  const raw = text.trim();
  if (!raw) throw new Error("No date or timestamp found in the input.");
  let date: Date;
  if (/^-?\d+(\.\d+)?$/.test(raw)) {
    const n = Number(raw);
    const ms = Math.abs(n) >= 1e14 ? n / 1e6 : Math.abs(n) >= 1e11 ? n : n * 1000;
    date = new Date(ms);
  } else {
    date = new Date(raw);
  }
  if (Number.isNaN(date.getTime())) throw new Error(`Could not parse "${raw.slice(0, 80)}" as a date. Try ISO 8601 (2026-01-31T12:00:00Z) or a UNIX timestamp.`);
  return date;
}

/* -------------------------------- Registry -------------------------------- */

export const textOperations: Operation[] = [
  {
    name: "To Upper Case",
    category: "Language",
    description: "Convert all letters to upper case.",
    args: [],
    run: textOp((text) => text.toUpperCase()),
  },
  {
    name: "To Lower Case",
    category: "Language",
    description: "Convert all letters to lower case.",
    args: [],
    run: textOp((text) => text.toLowerCase()),
  },
  {
    name: "To Snake Case",
    category: "Language",
    description: "Convert words or camelCase to snake_case.",
    args: [],
    run: textOp((text) => splitWords(text).map((word) => word.toLowerCase()).join("_")),
  },
  {
    name: "To Camel Case",
    category: "Language",
    description: "Convert words with spaces, underscores or hyphens to camelCase.",
    args: [],
    run: textOp((text) => toCamelCase(text)),
  },
  {
    name: "To Kebab Case",
    category: "Language",
    description: "Convert words or camelCase to kebab-case.",
    args: [],
    run: textOp((text) => splitWords(text).map((word) => word.toLowerCase()).join("-")),
  },
  {
    name: "Reverse String",
    category: "Language",
    description: "Reverse the characters of the input (Unicode code points are kept whole).",
    args: [],
    run: textOp((text) => Array.from(text).reverse().join("")),
  },
  {
    name: "Parse User Agent",
    category: "Utils",
    description: "Identify browser, version, rendering engine, operating system and device type from a User-Agent string. Simple pattern matching, not a full UA database.",
    args: [],
    run: textOp((text) => {
      const ua = text.trim();
      if (!ua) throw new Error("Parse User Agent needs a User-Agent string in the input.");
      const versionOf = (pattern: RegExp) => pattern.exec(ua)?.[1] ?? "unknown";
      let browser = "Unknown";
      let browserVersion = "unknown";
      let engine = "unknown";
      if (/Edg(?:e|A|iOS)?\//.test(ua)) {
        browser = "Microsoft Edge";
        browserVersion = versionOf(/Edg(?:e|A|iOS)?\/([\d.]+)/);
        engine = "Blink";
      } else if (/OPR\/|Opera/.test(ua)) {
        browser = "Opera";
        browserVersion = versionOf(/(?:OPR|Opera)\/([\d.]+)/);
        engine = "Blink";
      } else if (/SamsungBrowser\//.test(ua)) {
        browser = "Samsung Internet";
        browserVersion = versionOf(/SamsungBrowser\/([\d.]+)/);
        engine = "Blink";
      } else if (/CriOS\//.test(ua)) {
        browser = "Chrome (iOS)";
        browserVersion = versionOf(/CriOS\/([\d.]+)/);
        engine = "WebKit";
      } else if (/Chrome\//.test(ua) && !/Chromium\//.test(ua)) {
        browser = "Chrome";
        browserVersion = versionOf(/Chrome\/([\d.]+)/);
        engine = "Blink";
      } else if (/Firefox\/|FxiOS\//.test(ua)) {
        browser = /FxiOS\//.test(ua) ? "Firefox (iOS)" : "Firefox";
        browserVersion = versionOf(/(?:Firefox|FxiOS)\/([\d.]+)/);
        engine = "Gecko";
      } else if (/Version\/[\d.]+.*Safari\//.test(ua)) {
        browser = "Safari";
        browserVersion = versionOf(/Version\/([\d.]+)/);
        engine = "WebKit";
      } else if (/MSIE |Trident\//.test(ua)) {
        browser = "Internet Explorer";
        browserVersion = /rv:([\d.]+)/.exec(ua)?.[1] ?? versionOf(/MSIE ([\d.]+)/);
        engine = "Trident";
      } else if (/curl\//i.test(ua)) {
        browser = "curl";
        browserVersion = versionOf(/curl\/([\d.]+)/i);
      } else if (/PostmanRuntime\//i.test(ua)) {
        browser = "Postman Runtime";
        browserVersion = versionOf(/PostmanRuntime\/([\d.]+)/i);
      } else if (/python-requests\//i.test(ua)) {
        browser = "python-requests";
        browserVersion = versionOf(/python-requests\/([\d.]+)/i);
      } else if (/Wget\//i.test(ua)) {
        browser = "Wget";
        browserVersion = versionOf(/Wget\/([\d.]+)/i);
      } else if (/Go-http-client\//i.test(ua)) {
        browser = "Go HTTP client";
        browserVersion = versionOf(/Go-http-client\/([\d.]+)/i);
      }

      let os = "Unknown";
      if (/Windows NT 10\.0/.test(ua)) os = "Windows 10/11";
      else if (/Windows NT 6\.3/.test(ua)) os = "Windows 8.1";
      else if (/Windows NT 6\.1/.test(ua)) os = "Windows 7";
      else if (/Windows NT 6\.2/.test(ua)) os = "Windows 8";
      else if (/Windows NT/.test(ua)) os = "Windows (older NT)";
      else if (/Windows Phone/.test(ua)) os = "Windows Phone";
      else if (/Android[ /]?([\d.]+)?/.test(ua)) os = `Android${/Android[ /]?([\d.]+)/.exec(ua)?.[1] ? ` ${/Android[ /]?([\d.]+)/.exec(ua)?.[1]}` : ""}`;
      else if (/iPhone OS ([\d_]+)/.test(ua)) os = `iOS ${(/iPhone OS ([\d_]+)/.exec(ua)?.[1] ?? "").replace(/_/g, ".")}`;
      else if (/iPad/.test(ua)) os = "iPadOS";
      else if (/Mac OS X ([\d_.]+)/.test(ua)) os = `macOS ${(/Mac OS X ([\d_.]+)/.exec(ua)?.[1] ?? "").replace(/_/g, ".")}`;
      else if (/CrOS/.test(ua)) os = "ChromeOS";
      else if (/Ubuntu/.test(ua)) os = "Ubuntu";
      else if (/Linux/.test(ua)) os = "Linux";

      let device = "Desktop";
      if (/bot|crawler|spider|crawling|Googlebot|bingbot|YandexBot|DuckDuckBot|Baiduspider/i.test(ua)) device = "Bot / crawler";
      else if (/iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) device = "Tablet";
      else if (/Mobi|iPhone|Android.*Mobile|Windows Phone/.test(ua)) device = "Mobile";
      if (/curl|Wget|PostmanRuntime|python-requests|Go-http-client/i.test(ua)) device = "Script / API client";

      const result = {
        userAgent: ua,
        browser,
        browserVersion,
        engine,
        os,
        deviceType: device,
        isBot: device === "Bot / crawler",
      };
      return JSON.stringify(result, null, 2);
    }),
  },
  {
    name: "Regular expression",
    category: "Utils",
    description: "Match a JavaScript regular expression. The replacement defaults to $& (the whole match). Without the g flag, only the first match is returned.",
    args: [
      { name: "regex", label: "Regular expression", type: "string", value: "([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,})", placeholder: "Pattern without / slashes" },
      { name: "flags", label: "Flags (g, i, m, s, u, y)", type: "string", value: "g", placeholder: "g" },
      { name: "replacement", label: "Replacement ($& = whole match, $1 = group 1)", type: "string", value: "$&" },
    ],
    run: textOp((text, args) => {
      const pattern = strArg(args, "regex");
      if (!pattern) throw new Error("Regular expression needs a pattern.");
      const flags = strArg(args, "flags", "g").replace(/[^dgimsuvy]/g, "");
      let regex: RegExp;
      try {
        regex = new RegExp(pattern, flags);
      } catch (error) {
        throw new Error(`Invalid regular expression: ${error instanceof Error ? error.message : "syntax error"}`);
      }
      const replacement = strArg(args, "replacement", "$&");
      if (flags.includes("g")) return text.replace(regex, replacement);
      const match = regex.exec(text);
      if (!match) return "";
      if (replacement === "$&") return match[0];
      const single = new RegExp(pattern, flags);
      return text.replace(single, replacement);
    }),
  },
  {
    name: "Find / Replace",
    category: "Utils",
    description: "Find text or a regular expression and replace it. Choose All to replace every occurrence.",
    args: [
      { name: "find", label: "Find", type: "string", value: "", placeholder: "Text to find" },
      { name: "replace", label: "Replace with", type: "string", value: "", placeholder: "Replacement (may be empty)" },
      { name: "mode", label: "Occurrences", type: "option", value: "All", options: ["All", "First"] },
      { name: "caseInsensitive", label: "Ignore case", type: "boolean", value: false },
      { name: "useRegex", label: "Find is a regular expression", type: "boolean", value: false },
    ],
    run: textOp((text, args) => {
      const find = strArg(args, "find");
      if (!find) throw new Error("Find / Replace needs text to find.");
      const replacement = strArg(args, "replace");
      const all = strArg(args, "mode", "All") === "All";
      const ignoreCase = boolArg(args, "caseInsensitive");
      if (boolArg(args, "useRegex")) {
        const flags = `${all ? "g" : ""}${ignoreCase ? "i" : ""}`;
        let regex: RegExp;
        try {
          regex = new RegExp(find, flags);
        } catch (error) {
          throw new Error(`Invalid regular expression: ${error instanceof Error ? error.message : "syntax error"}`);
        }
        return text.replace(regex, replacement);
      }
      if (ignoreCase) {
        const escaped = find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return text.replace(new RegExp(escaped, all ? "gi" : "i"), () => replacement);
      }
      return all ? text.split(find).join(replacement) : text.replace(find, () => replacement);
    }),
  },
  {
    name: "Entropy",
    category: "Utils",
    description: "Calculate Shannon entropy in bits per byte and total bits, with the number of unique byte values. High entropy can indicate encryption or compression.",
    args: [],
    run: (input) => {
      if (input.length === 0) return encodeUtf8("Shannon entropy: 0 bits per byte\nInput length: 0 bytes\nUnique byte values: 0");
      const { entropy, unique } = calculateEntropy(input);
      const interpretation = entropy > 7.5 ? "very high (close to random: encrypted, compressed or random data)" : entropy > 6 ? "high (possibly compressed/encrypted or diverse text)" : entropy > 4 ? "moderate (typical mixed text or code)" : "low (repetitive data or plain text)";
      return encodeUtf8(
        [
          `Shannon entropy: ${entropy.toFixed(6)} bits per byte`,
          `Maximum for 8-bit data: 8 bits per byte`,
          `Total entropy: ${(entropy * input.length).toFixed(3)} bits`,
          `Input length: ${input.length.toLocaleString()} bytes`,
          `Unique byte values: ${unique}`,
          `Interpretation: ${interpretation}`,
        ].join("\n"),
      );
    },
  },
  {
    name: "Frequency distribution",
    category: "Utils",
    description: "Count how often each byte value appears and show a table sorted by frequency.",
    args: [],
    run: (input) => {
      if (input.length === 0) return encodeUtf8("Frequency distribution: input is empty.");
      const { counts } = calculateEntropy(input);
      const total = input.length;
      const lines = [`Frequency distribution (${total.toLocaleString()} bytes, ${counts.length} unique values)`, "", "Value      Count      Frequency   Bar"];
      const max = counts[0]?.count ?? 1;
      for (const { byte, count } of counts) {
        const pct = ((count / total) * 100).toFixed(2).padStart(6);
        const bar = "#".repeat(Math.max(1, Math.round((count / max) * 24)));
        lines.push(`${byteLabel(byte).padEnd(10)} ${String(count).padStart(9)}  ${pct}%  ${bar}`);
      }
      return encodeUtf8(lines.join("\n"));
    },
  },
  {
    name: "Remove Whitespace",
    category: "Utils",
    description: "Remove whitespace from text: all whitespace, line breaks, or repeated spaces.",
    args: [{ name: "mode", label: "Mode", type: "option", value: "All whitespace", options: ["All whitespace", "Line breaks only", "Repeated spaces"] }],
    run: textOp((text, args) => {
      const mode = strArg(args, "mode", "All whitespace");
      if (mode === "Line breaks only") return text.replace(/[\r\n]+/g, "");
      if (mode === "Repeated spaces") return text.replace(/[ \t]+/g, " ").replace(/ *\r?\n */g, "\n").trim();
      return text.replace(/\s+/g, "");
    }),
  },
  {
    name: "Sort",
    category: "Utils",
    description: "Sort input lines alphabetically, by length or numerically.",
    args: [{ name: "order", label: "Order", type: "option", value: "Alphabetical (A-Z)", options: ["Alphabetical (A-Z)", "Alphabetical (Z-A)", "Length (short first)", "Length (long first)", "Numeric (ascending)"] }],
    run: textOp((text, args) => {
      const order = strArg(args, "order", "Alphabetical (A-Z)");
      const lines = text.split(/\r?\n/);
      const sorted = [...lines];
      if (order === "Alphabetical (A-Z)") sorted.sort((a, b) => a.localeCompare(b));
      else if (order === "Alphabetical (Z-A)") sorted.sort((a, b) => b.localeCompare(a));
      else if (order === "Length (short first)") sorted.sort((a, b) => a.length - b.length || a.localeCompare(b));
      else if (order === "Length (long first)") sorted.sort((a, b) => b.length - a.length || a.localeCompare(b));
      else {
        const value = (line: string) => {
          const match = /-?\d+(\.\d+)?/.exec(line);
          return match ? Number(match[0]) : Number.POSITIVE_INFINITY;
        };
        sorted.sort((a, b) => value(a) - value(b));
      }
      return sorted.join("\n");
    }),
  },
  {
    name: "Unique",
    category: "Utils",
    description: "Remove duplicate lines, keeping the first occurrence.",
    args: [{ name: "mode", label: "Mode", type: "option", value: "All lines", options: ["All lines", "Adjacent lines"] }],
    run: textOp((text, args) => {
      const lines = text.split(/\r?\n/);
      if (strArg(args, "mode", "All lines") === "Adjacent lines") return lines.filter((line, index) => index === 0 || line !== lines[index - 1]).join("\n");
      const seen = new Set<string>();
      return lines.filter((line) => (seen.has(line) ? false : (seen.add(line), true))).join("\n");
    }),
  },
  {
    name: "Split",
    category: "Utils",
    description: "Split text on a delimiter (supports \\n, \\t, \\r\\n and \\xNN escapes) and show one item per line.",
    args: [{ name: "delimiter", label: "Delimiter", type: "string", value: ",", placeholder: ", or \\n" }],
    run: textOp((text, args) => text.split(decodeEscapes(strArg(args, "delimiter", ","))).join("\n")),
  },
  {
    name: "Join",
    category: "Utils",
    description: "Join input lines with a delimiter (supports \\n, \\t and \\xNN escapes).",
    args: [{ name: "delimiter", label: "Delimiter", type: "string", value: "\\n", placeholder: ", or \\n" }],
    run: textOp((text, args) => text.replace(/\r?\n$/, "").split(/\r?\n/).join(decodeEscapes(strArg(args, "delimiter", "\\n")))),
  },
  {
    name: "From UNIX Timestamp",
    category: "Date / Time",
    description: "Convert a UNIX timestamp (seconds, milliseconds, microseconds or nanoseconds) to ISO 8601, UTC, local time and more.",
    args: [{ name: "units", label: "Units", type: "option", value: "Auto", options: ["Auto", "Seconds", "Milliseconds", "Microseconds", "Nanoseconds"] }],
    run: textOp((text, args) => {
      const raw = text.trim();
      if (!/^-?\d+(\.\d+)?$/.test(raw)) throw new Error("From UNIX Timestamp needs a number, for example 1700000000.");
      const value = Number(raw);
      if (!Number.isFinite(value)) throw new Error("Timestamp is not a finite number.");
      const units = strArg(args, "units", "Auto");
      let ms: number;
      if (units === "Seconds") ms = value * 1000;
      else if (units === "Milliseconds") ms = value;
      else if (units === "Microseconds") ms = value / 1000;
      else if (units === "Nanoseconds") ms = value / 1_000_000;
      else ms = Math.abs(value) >= 1e17 ? value / 1e6 : Math.abs(value) >= 1e14 ? value / 1e3 : Math.abs(value) >= 1e11 ? value : value * 1000;
      const date = new Date(ms);
      if (Number.isNaN(date.getTime())) throw new Error("Timestamp is outside the range that JavaScript dates can represent.");
      return formatDateDetails(date);
    }),
  },
  {
    name: "To UNIX Timestamp",
    category: "Date / Time",
    description: "Convert a date/time string (ISO 8601 and other formats that JavaScript Date accepts) to a UNIX timestamp.",
    args: [{ name: "units", label: "Units", type: "option", value: "Seconds", options: ["Seconds", "Milliseconds"] }],
    run: textOp((text, args) => {
      const date = parseDateInput(text);
      const seconds = Math.floor(date.getTime() / 1000);
      return strArg(args, "units", "Seconds") === "Milliseconds" ? String(date.getTime()) : String(seconds);
    }),
  },
  {
    name: "Parse DateTime",
    category: "Date / Time",
    description: "Parse a date/time string or UNIX timestamp and show ISO 8601, UTC, local time, UNIX time, day of week and more.",
    args: [],
    run: textOp((text) => formatDateDetails(parseDateInput(text))),
  },
  {
    name: "Extract IP addresses",
    category: "Extractors",
    description: "Extract IPv4 and IPv6 addresses from text. Octets are validated and timestamp-like colon groups are ignored.",
    args: [
      { name: "type", label: "Address type", type: "option", value: "IPv4 and IPv6", options: ["IPv4 and IPv6", "IPv4 only", "IPv6 only"] },
      { name: "unique", label: "Unique only", type: "boolean", value: true },
    ],
    run: textOp((text, args) => {
      const type = strArg(args, "type", "IPv4 and IPv6");
      let found: string[] = [];
      if (type !== "IPv6 only") found = found.concat(extractIPv4(text));
      if (type !== "IPv4 only") found = found.concat(extractIPv6(text));
      const values = boolArg(args, "unique", true) ? uniqueStrings(found) : found;
      return values.length ? values.join("\n") : "(no IP addresses found)";
    }),
  },
  {
    name: "Extract URLs",
    category: "Extractors",
    description: "Extract http:// and https:// URLs from text. Trailing sentence punctuation is removed.",
    args: [{ name: "unique", label: "Unique only", type: "boolean", value: true }],
    run: textOp((text, args) => {
      const found = extractUrls(text);
      const values = boolArg(args, "unique", true) ? uniqueStrings(found) : found;
      return values.length ? values.join("\n") : "(no URLs found)";
    }),
  },
  {
    name: "Extract Email addresses",
    category: "Extractors",
    description: "Extract e-mail addresses from text.",
    args: [{ name: "unique", label: "Unique only", type: "boolean", value: true }],
    run: textOp((text, args) => {
      const found = extractEmails(text);
      const values = boolArg(args, "unique", true) ? uniqueStrings(found) : found;
      return values.length ? values.join("\n") : "(no e-mail addresses found)";
    }),
  },
  {
    name: "Extract Domains",
    category: "Extractors",
    description: "Extract domain names and hostnames from text. Domains inside e-mail addresses are skipped.",
    args: [
      { name: "unique", label: "Unique only", type: "boolean", value: true },
      { name: "lowercase", label: "Lower case", type: "boolean", value: false },
    ],
    run: textOp((text, args) => {
      let found = extractDomainMatches(text).map((match) => (boolArg(args, "lowercase") ? match.domain.toLowerCase() : match.domain));
      if (boolArg(args, "unique", true)) found = uniqueStrings(found);
      return found.length ? found.join("\n") : "(no domains found)";
    }),
  },
  {
    name: "Extract Hashes",
    category: "Extractors",
    description: "Extract hex hashes (MD5, SHA-1, SHA-224, SHA-256, SHA-384, SHA-512) and bcrypt strings, with an optional type label.",
    args: [{ name: "labels", label: "Show hash type", type: "boolean", value: true }],
    run: textOp((text, args) => {
      const hashes = uniqueStrings(extractHashes(text));
      if (hashes.length === 0) return "(no hashes found)";
      return hashes.map((hash) => (boolArg(args, "labels", true) ? `${hash}  [${hashKind(hash)}]` : hash)).join("\n");
    }),
  },
  {
    name: "Strings",
    category: "Extractors",
    description: "Extract printable strings from binary or text input. UTF-16LE mode reads two-byte characters, like the strings -el command.",
    args: [
      { name: "minLength", label: "Minimum length", type: "number", value: 4 },
      { name: "encoding", label: "Encoding", type: "option", value: "ASCII", options: ["ASCII", "UTF-16LE"] },
    ],
    run: (input, args) => {
      const minLength = Math.max(1, Math.min(10_000, Math.floor(numArg(args, "minLength", 4))));
      const encoding = strArg(args, "encoding", "ASCII");
      const out: string[] = [];
      if (encoding === "UTF-16LE") {
        let current = "";
        for (let offset = 0; offset + 1 < input.length; offset += 2) {
          const code = input[offset] | (input[offset + 1] << 8);
          const printable = (code >= 32 && code !== 127) || code >= 160;
          if (printable) current += String.fromCharCode(code);
          else {
            if (current.length >= minLength) out.push(current);
            current = "";
          }
        }
        if (current.length >= minLength) out.push(current);
      } else {
        let current = "";
        for (const byte of input) {
          if (byte >= 32 && byte <= 126) current += String.fromCharCode(byte);
          else {
            if (current.length >= minLength) out.push(current);
            current = "";
          }
        }
        if (current.length >= minLength) out.push(current);
      }
      return encodeUtf8(out.length ? out.join("\n") : `(no printable strings of length ${minLength} or more found)`);
    },
  },
  {
    name: "Detect File Type",
    category: "Forensics",
    description: "Identify a file from its magic bytes (never from its name) and show its MIME type, first bytes and image dimensions when available.",
    args: [],
    run: (input) => {
      const type = detectFileType(input);
      const dims = parseImageDimensions(input);
      const lines = [
        `Detected type: ${type ? type.name : "Unknown binary data"}`,
        `MIME type:     ${type ? type.mime : "application/octet-stream"}`,
        `Description:   ${type ? type.description : "No known magic signature matched."}`,
        `Size:          ${input.length.toLocaleString()} bytes`,
        `First bytes:   ${toHex(input.subarray(0, Math.min(32, input.length)), " ")}`,
      ];
      if (dims) lines.push(`Dimensions:    ${dims.width} x ${dims.height} (${dims.format})`);
      return encodeUtf8(lines.join("\n"));
    },
  },
  {
    name: "Extract IOCs",
    category: "Forensics",
    description: "Extract indicators of compromise from text: URLs, IP addresses, domains, e-mail addresses, hashes and CVE IDs, grouped by type.",
    args: [],
    run: textOp((text) => {
      const ips = uniqueStrings([...extractIPv4(text), ...extractIPv6(text)]);
      const urls = uniqueStrings(extractUrls(text));
      const emails = uniqueStrings(extractEmails(text));
      const urlDomains = new Set(urls.map((url) => { try { return new URL(url).hostname.toLowerCase(); } catch { return ""; } }));
      const domains = uniqueStrings(extractDomainMatches(text).map((match) => match.domain.toLowerCase())).filter((domain) => !urlDomains.has(domain) && !emails.some((email) => email.toLowerCase().endsWith(`@${domain}`)));
      const hashes = uniqueStrings(extractHashes(text));
      const cves = uniqueStrings(extractCves(text));
      const sections = [
        formatList("URLs", urls),
        formatList("IP addresses", ips),
        formatList("Domains", domains),
        formatList("E-mail addresses", emails),
        formatList("Hashes", hashes),
        formatList("CVEs", cves),
      ];
      const total = urls.length + ips.length + domains.length + emails.length + hashes.length + cves.length;
      return [`IOC summary: ${total} unique indicator(s) found`, "", ...sections].join("\n\n");
    }),
  },
  {
    name: "Parse Image Dimensions",
    category: "Forensics",
    description: "Read width and height from PNG, JPEG, GIF and WebP files without decoding the pixels.",
    args: [],
    run: (input) => {
      const dims = parseImageDimensions(input);
      if (!dims) throw new Error("Could not read image dimensions. Supported formats: PNG, JPEG, GIF and WebP.");
      return encodeUtf8([`Format: ${dims.format}`, `Width:  ${dims.width} px`, `Height: ${dims.height} px`, `Megapixels: ${((dims.width * dims.height) / 1_000_000).toFixed(2)}`].join("\n"));
    },
  },
  {
    name: "Analyse File",
    category: "Forensics",
    description: "Summarise a file: detected type, size, MD5, SHA-1, SHA-256, entropy and image dimensions. Nothing is executed or opened.",
    args: [],
    run: async (input) => {
      const type = detectFileType(input);
      const dims = parseImageDimensions(input);
      const md5 = md5Bytes(input);
      const sha1 = await digestBytes("SHA-1", input);
      const sha256 = await digestBytes("SHA-256", input);
      const entropy = input.length > 0 ? calculateEntropy(input).entropy : 0;
      const lines = [
        "File analysis (static only, nothing was executed)",
        "=================================================",
        `Type:     ${type ? `${type.name} (${type.mime})` : "Unknown binary data"}`,
        `Size:     ${input.length.toLocaleString()} bytes`,
        `Entropy:  ${entropy.toFixed(4)} bits per byte`,
        `MD5:      ${toHex(md5)}`,
        `SHA-1:    ${toHex(sha1)}`,
        `SHA-256:  ${toHex(sha256)}`,
        `Magic:    ${toHex(input.subarray(0, Math.min(16, input.length)), " ")}`,
      ];
      if (dims) lines.push(`Image:    ${dims.width} x ${dims.height} (${dims.format})`);
      lines.push("", "Magic hints:", analyseMagic(input).split("\n").slice(2).join("\n"));
      return encodeUtf8(lines.join("\n"));
    },
  },
];

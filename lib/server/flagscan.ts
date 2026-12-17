/**
 * Flag scanner for CTF challenge files.
 *
 * Runs on the server over text extracted from an upload. It looks for flag-shaped
 * strings directly, then through common encoding layers (base64, base32, hex, URL,
 * ROT13, Caesar shifts, reversal). It only reads text; it never executes anything.
 * The LLM cannot decode long data reliably, so doing this in code first makes the
 * final answer far more accurate.
 */

export interface FlagScanResult {
  /** Flag-shaped strings with the path that produced them, for example "base64 > rot13". */
  hits: { flag: string; via: string }[];
}

// Known CTF prefixes, then a generic WORD{...} shape.
const KNOWN_PREFIX =
  "flag|ctf|picoctf|htb|thm|cyberchef|root|pwn|key|secret|hackthebox|tryhackme|ductf|uiuctf|cscg|dctf|bsides|csaw|wgmy|n00bz|lactf|corctf|ugra|bctf|hitcon|defcon|rctf|tjctf|sunshinectf";
const FLAG_RE = new RegExp(`(?:\\b(?:${KNOWN_PREFIX})|\\b[A-Za-z0-9_]{2,12})\\{[\\x21-\\x7a\\x7c\\x7e]{3,200}?\\}`, "gi");

const KNOWN_RE = new RegExp(`^(?:${KNOWN_PREFIX})\\{`, "i");

const MAX_INPUT = 400_000; // chars scanned per layer
const MAX_HITS = 12;
const MAX_DEPTH = 4;
const MAX_CANDIDATES_PER_LAYER = 40;

function isMostlyPrintable(text: string): boolean {
  if (text.length === 0) return false;
  let ok = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if ((c >= 32 && c < 127) || c === 9 || c === 10 || c === 13) ok++;
  }
  return ok / text.length > 0.85;
}

function bytesToText(bytes: Buffer): string {
  return bytes.toString("latin1");
}

function rot(text: string, n: number): string {
  return text.replace(/[a-z]/gi, (ch) => {
    const base = ch <= "Z" ? 65 : 97;
    return String.fromCharCode(((ch.charCodeAt(0) - base + n) % 26) + base);
  });
}

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32Decode(input: string): Buffer | null {
  const clean = input.replace(/=+$/g, "").toUpperCase();
  if (clean.length < 8) return null;
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** Produce decoded variants of a string. Each is labelled with the transform used. */
function variants(text: string): { label: string; text: string }[] {
  const out: { label: string; text: string }[] = [];
  const add = (label: string, value: string | null | undefined) => {
    if (value && value.length >= 6 && value !== text && isMostlyPrintable(value)) out.push({ label, text: value });
  };

  // base64 / base64url runs
  const b64Runs = text.match(/[A-Za-z0-9+/_-]{16,}={0,2}/g) ?? [];
  for (const run of b64Runs.slice(0, MAX_CANDIDATES_PER_LAYER)) {
    try {
      const normal = run.replace(/-/g, "+").replace(/_/g, "/");
      add("base64", bytesToText(Buffer.from(normal, "base64")));
    } catch {
      // ignore
    }
  }
  // base32 runs
  const b32Runs = text.match(/[A-Z2-7]{16,}={0,6}/g) ?? [];
  for (const run of b32Runs.slice(0, MAX_CANDIDATES_PER_LAYER)) {
    const decoded = base32Decode(run);
    if (decoded) add("base32", bytesToText(decoded));
  }
  // hex runs (with optional separators)
  const hexRuns = text.match(/(?:[0-9a-fA-F]{2}[\s:,]?){8,}/g) ?? [];
  for (const run of hexRuns.slice(0, MAX_CANDIDATES_PER_LAYER)) {
    const compact = run.replace(/[^0-9a-fA-F]/g, "");
    if (compact.length >= 16 && compact.length % 2 === 0) add("hex", bytesToText(Buffer.from(compact, "hex")));
  }
  // \xNN or 0xNN escapes
  if (/(?:\\x[0-9a-fA-F]{2}){4,}/.test(text)) {
    add("\\x escapes", text.replace(/\\x([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))));
  }
  // binary 8-bit groups
  const binRun = text.match(/(?:[01]{8}[\s,]*){6,}/g);
  if (binRun) {
    for (const run of binRun.slice(0, 10)) {
      const bits = run.replace(/[^01]/g, "");
      const chars: string[] = [];
      for (let i = 0; i + 8 <= bits.length; i += 8) chars.push(String.fromCharCode(parseInt(bits.slice(i, i + 8), 2)));
      add("binary", chars.join(""));
    }
  }
  // URL encoding
  if (/%[0-9a-fA-F]{2}/.test(text)) {
    try {
      add("url", decodeURIComponent(text));
    } catch {
      // ignore malformed sequences
    }
  }
  // Caesar / ROT
  add("rot13", rot(text, 13));
  for (let n = 1; n < 26; n++) if (n !== 13) add(`caesar+${n}`, rot(text, n));
  // reversed
  add("reverse", [...text].reverse().join(""));
  return out;
}

function collect(text: string, via: string, seen: Set<string>, hits: FlagScanResult["hits"]): void {
  // Letter-shifting transforms turn almost any text into WORD{...} shapes, so for those
  // only accept a known CTF prefix. Other layers accept any WORD{...} shape.
  const strict = /caesar|rot13|reverse/.test(via);
  for (const match of text.matchAll(FLAG_RE)) {
    const flag = match[0];
    if (strict && !KNOWN_RE.test(flag)) continue;
    // Skip obvious code such as function() { ... } or tiny templates.
    if (/^\w+\{\s*$/.test(flag) || /[;()]/.test(flag.slice(0, 8))) continue;
    if (seen.has(flag)) continue;
    seen.add(flag);
    hits.push({ flag, via });
    if (hits.length >= MAX_HITS) return;
  }
}

/** Scan text for flags directly and through up to MAX_DEPTH layers of common encodings. */
export function scanForFlags(raw: string): FlagScanResult {
  const hits: FlagScanResult["hits"] = [];
  const seen = new Set<string>();
  const text = raw.length > MAX_INPUT ? raw.slice(0, MAX_INPUT) : raw;
  collect(text, "plain text", seen, hits);

  let layer: { label: string; text: string }[] = [{ label: "", text }];
  const visited = new Set<string>();
  const deadline = Date.now() + 1500; // hard time budget so uploads stay fast

  for (let depth = 1; depth <= MAX_DEPTH && hits.length < MAX_HITS; depth++) {
    const next: { label: string; text: string }[] = [];
    for (const item of layer) {
      if (Date.now() > deadline) break;
      for (const variant of variants(item.text)) {
        const key = variant.text.slice(0, 200) + ":" + variant.text.length;
        if (visited.has(key)) continue;
        visited.add(key);
        const label = item.label ? `${item.label} > ${variant.label}` : variant.label;
        collect(variant.text, label, seen, hits);
        if (hits.length >= MAX_HITS) break;
        // Only keep going deeper for the transforms that usually chain (not Caesar spam).
        if (!variant.label.startsWith("caesar") && next.length < 60) next.push({ label, text: variant.text });
      }
      if (hits.length >= MAX_HITS) break;
    }
    layer = next;
    if (layer.length === 0 || Date.now() > deadline) break;
  }
  // Known prefixes first, then the rest in the order found.
  hits.sort((a, b) => Number(KNOWN_RE.test(b.flag)) - Number(KNOWN_RE.test(a.flag)));
  return { hits };
}

/** Pull printable ASCII and UTF-16LE strings out of binary data, like the `strings` tool. */
export function extractStrings(bytes: Uint8Array, minLength = 6): string {
  const out: string[] = [];
  let current = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b >= 32 && b < 127) current += String.fromCharCode(b);
    else {
      if (current.length >= minLength) out.push(current);
      current = "";
    }
  }
  if (current.length >= minLength) out.push(current);

  // UTF-16LE: printable byte followed by 0x00
  let wide = "";
  for (let i = 0; i + 1 < bytes.length; i += 1) {
    if (bytes[i] >= 32 && bytes[i] < 127 && bytes[i + 1] === 0) {
      wide += String.fromCharCode(bytes[i]);
      i++;
    } else {
      if (wide.length >= minLength) out.push(wide);
      wide = "";
    }
  }
  if (wide.length >= minLength) out.push(wide);
  return out.join("\n");
}

/** Format scan hits as a block that is put at the top of the extracted file text. */
export function formatScanBlock(result: FlagScanResult): string {
  if (result.hits.length === 0) return "";
  const lines = result.hits.map((hit, i) => `${i + 1}. ${hit.flag}   (found via: ${hit.via})`);
  return `[Automatic flag scanner found ${result.hits.length} flag-shaped string(s) in this file. These come from code, not from the AI. Check them before answering.]\n${lines.join("\n")}\n[End of scanner findings]\n\n`;
}

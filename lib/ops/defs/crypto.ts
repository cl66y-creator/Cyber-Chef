import { boolArg, numArg, strArg } from "../args";
import { analyseMagic } from "../analysis";
import {
  bytesFromHexLoose,
  decodeUtf8,
  encodeUtf8,
  fromBase64,
  toBase64,
  toHex,
} from "../encoding";
import { crc32, digestBytes, hmacBytes, md5Bytes } from "../hash";
import { formatCertificate, parseCertificateDer, parsePemBlocks } from "../x509";
import type { ArgValue, Operation, OperationArg } from "../types";

function textOp(fn: (text: string, args: Record<string, ArgValue>) => string | Promise<string>): Operation["run"] {
  return async (input, args) => encodeUtf8(await fn(decodeUtf8(input), args));
}

function getSubtle(): SubtleCrypto {
  if (typeof crypto === "undefined" || !crypto.subtle) {
    throw new Error("Web Crypto is not available. Use a modern browser on HTTPS or localhost.");
  }
  return crypto.subtle;
}

/* ------------------------------ Encryption -------------------------------- */

function rot13(text: string): string {
  return text.replace(/[A-Za-z]/g, (ch) => {
    const base = ch <= "Z" ? 65 : 97;
    return String.fromCharCode(((ch.charCodeAt(0) - base + 13) % 26) + base);
  });
}

function rot47(text: string): string {
  return text.replace(/[!-~]/g, (ch) => String.fromCharCode(33 + ((ch.charCodeAt(0) - 33 + 47) % 94)));
}

const VIGENERE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function vigenere(text: string, key: string, decode: boolean): string {
  const keyLetters = key.toUpperCase().replace(/[^A-Z]/g, "");
  if (!keyLetters) throw new Error("Vigenère needs a key that contains at least one letter (A-Z).");
  let keyIndex = 0;
  return text.replace(/[A-Za-z]/g, (ch) => {
    const base = ch <= "Z" ? 65 : 97;
    const shift = VIGENERE_ALPHABET.indexOf(keyLetters[keyIndex % keyLetters.length]);
    keyIndex++;
    const offset = decode ? -shift : shift;
    return String.fromCharCode(((ch.charCodeAt(0) - base + offset + 26) % 26) + base);
  });
}

const KEY_FORMAT_OPTIONS = ["UTF-8", "Hex", "Base64"];

function keyToBytes(key: string, format: string): Uint8Array {
  if (format === "Hex") return bytesFromHexLoose(key);
  if (format === "Base64") return fromBase64(key);
  return encodeUtf8(key);
}

async function deriveAesKey(passphrase: string, salt: Uint8Array, usage: KeyUsage): Promise<CryptoKey> {
  const subtle = getSubtle();
  const baseKey = await subtle.importKey("raw", encodeUtf8(passphrase) as unknown as BufferSource, "PBKDF2", false, ["deriveKey"]);
  return subtle.deriveKey(
    { name: "PBKDF2", salt: salt as unknown as BufferSource, iterations: 100_000, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    [usage],
  );
}

const AES_AAD = encodeUtf8("CyberChef-AES-GCM-v1");

async function aesEncrypt(passphrase: string, input: Uint8Array): Promise<Uint8Array> {
  if (!passphrase) throw new Error("AES Encrypt needs a passphrase.");
  const subtle = getSubtle();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt, "encrypt");
  const cipher = new Uint8Array(
    await subtle.encrypt(
      { name: "AES-GCM", iv: iv as unknown as BufferSource, additionalData: AES_AAD as unknown as BufferSource, tagLength: 128 },
      key,
      input as unknown as BufferSource,
    ),
  );
  return encodeUtf8(`CC1.${toBase64(salt)}.${toBase64(iv)}.${toBase64(cipher)}`);
}

async function aesDecrypt(passphrase: string, input: Uint8Array): Promise<Uint8Array> {
  if (!passphrase) throw new Error("AES Decrypt needs the passphrase used for encryption.");
  const text = decodeUtf8(input).trim();
  const parts = text.split(".");
  if (parts.length !== 4 || parts[0] !== "CC1") {
    throw new Error("AES Decrypt expected a value made by \"AES Encrypt\" (format CC1.salt.iv.ciphertext).");
  }
  let salt: Uint8Array;
  let iv: Uint8Array;
  let cipher: Uint8Array;
  try {
    salt = fromBase64(parts[1]);
    iv = fromBase64(parts[2]);
    cipher = fromBase64(parts[3]);
  } catch {
    throw new Error("AES Decrypt could not decode the salt, IV or ciphertext. The data may be corrupted.");
  }
  try {
    const subtle = getSubtle();
    const key = await deriveAesKey(passphrase, salt, "decrypt");
    return new Uint8Array(
      await subtle.decrypt(
        { name: "AES-GCM", iv: iv as unknown as BufferSource, additionalData: AES_AAD as unknown as BufferSource, tagLength: 128 },
        key,
        cipher as unknown as BufferSource,
      ),
    );
  } catch {
    throw new Error("AES Decrypt failed. The passphrase is wrong or the data was changed or corrupted.");
  }
}

/* -------------------------------- Hashing --------------------------------- */

function hashOutputArg(): OperationArg {
  return { name: "output", label: "Output format", type: "option", value: "Hex", options: ["Hex", "Hex (uppercase)", "Base64"] };
}

function formatHash(bytes: Uint8Array, output: string): string {
  if (output === "Base64") return toBase64(bytes);
  if (output === "Hex (uppercase)") return toHex(bytes, "", true);
  return toHex(bytes);
}

function hashOperation(name: string, algorithm: "MD5" | "SHA-1" | "SHA-256" | "SHA-384" | "SHA-512", description: string): Operation {
  return {
    name,
    category: "Hashing",
    description,
    args: [hashOutputArg()],
    run: async (input, args) => {
      const bytes = algorithm === "MD5" ? md5Bytes(input) : await digestBytes(algorithm, input);
      return encodeUtf8(formatHash(bytes, strArg(args, "output", "Hex")));
    },
  };
}

const HMAC_HASHES = ["SHA-256", "SHA-1", "SHA-384", "SHA-512"] as const;

/* ------------------------------ Compression ------------------------------- */

async function streamTransform(input: Uint8Array, format: "gzip" | "deflate", decompress: boolean, opName: string): Promise<Uint8Array> {
  if (typeof CompressionStream === "undefined" || typeof DecompressionStream === "undefined") {
    throw new Error(`${opName} needs the Compression Streams API. Use a current version of Chrome, Edge, Firefox or Safari.`);
  }
  try {
    const stream =
      format === "gzip"
        ? decompress
          ? new Blob([input as unknown as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"))
          : new Blob([input as unknown as BlobPart]).stream().pipeThrough(new CompressionStream("gzip"))
        : decompress
          ? new Blob([input as unknown as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate"))
          : new Blob([input as unknown as BlobPart]).stream().pipeThrough(new CompressionStream("deflate"));
    const buffer = await new Response(stream).arrayBuffer();
    return new Uint8Array(buffer);
  } catch {
    throw new Error(`${opName} failed: the input is not valid ${format === "gzip" ? "gzip" : "zlib/deflate"} data.`);
  }
}

/* ------------------------------ Public Key -------------------------------- */

function pemOrBase64ToDer(text: string, preferredLabel?: string): { der: Uint8Array; label: string } {
  const blocks = parsePemBlocks(text);
  if (blocks.length > 0) {
    const block = (preferredLabel ? blocks.find((b) => b.label === preferredLabel) : undefined) ?? blocks[0];
    return { der: block.der, label: block.label };
  }
  const compact = text.replace(/\s+/g, "");
  if (compact.length > 64 && /^[A-Za-z0-9+/]+={0,2}$/.test(compact)) {
    return { der: fromBase64(compact), label: "raw Base64 (no PEM header)" };
  }
  throw new Error("No PEM block found. Paste a PEM value such as -----BEGIN CERTIFICATE----- ... -----END CERTIFICATE-----.");
}

/* -------------------------------- Registry -------------------------------- */

export const cryptoOperations: Operation[] = [
  {
    name: "AES Encrypt",
    category: "Encryption / Encoding",
    description: "Encrypt with AES-256-GCM using a passphrase (PBKDF2-SHA256, 100,000 iterations, random salt and IV). Output format: CC1.salt.iv.ciphertext.",
    args: [
      { name: "passphrase", label: "Passphrase", type: "string", value: "", placeholder: "Enter a strong passphrase" },
    ],
    run: (input, args) => aesEncrypt(strArg(args, "passphrase"), input),
  },
  {
    name: "AES Decrypt",
    category: "Encryption / Encoding",
    description: "Decrypt data produced by \"AES Encrypt\" with the same passphrase.",
    args: [
      { name: "passphrase", label: "Passphrase", type: "string", value: "", placeholder: "Same passphrase used to encrypt" },
    ],
    run: (input, args) => aesDecrypt(strArg(args, "passphrase"), input),
  },
  {
    name: "ROT13",
    category: "Encryption / Encoding",
    description: "Rotate A-Z and a-z by 13 places. ROT13 is its own inverse.",
    args: [],
    run: textOp((text) => rot13(text)),
  },
  {
    name: "ROT47",
    category: "Encryption / Encoding",
    description: "Rotate all printable ASCII characters (33-126) by 47 places. ROT47 is its own inverse.",
    args: [],
    run: textOp((text) => rot47(text)),
  },
  {
    name: "XOR",
    category: "Encryption / Encoding",
    description: "XOR raw bytes with a repeating key. Key formats: UTF-8 text, hex or Base64. Output is raw bytes (use To Hex to view them).",
    args: [
      { name: "key", label: "Key", type: "string", value: "", placeholder: "Secret key" },
      { name: "keyFormat", label: "Key format", type: "option", value: "UTF-8", options: KEY_FORMAT_OPTIONS },
    ],
    run: (input, args) => {
      const key = keyToBytes(strArg(args, "key"), strArg(args, "keyFormat", "UTF-8"));
      if (key.length === 0) throw new Error("XOR needs a non-empty key.");
      const out = new Uint8Array(input.length);
      for (let i = 0; i < input.length; i++) out[i] = input[i] ^ key[i % key.length];
      return out;
    },
  },
  {
    name: "Vigenère Encode",
    category: "Encryption / Encoding",
    description: "Encrypt letters with the Vigenère polyalphabetic cipher. Non-letter characters are kept unchanged.",
    args: [{ name: "key", label: "Key (letters A-Z)", type: "string", value: "", placeholder: "KEY" }],
    run: textOp((text, args) => vigenere(text, strArg(args, "key"), false)),
  },
  {
    name: "Vigenère Decode",
    category: "Encryption / Encoding",
    description: "Decrypt Vigenère text with the same key that was used to encrypt it.",
    args: [{ name: "key", label: "Key (letters A-Z)", type: "string", value: "", placeholder: "KEY" }],
    run: textOp((text, args) => vigenere(text, strArg(args, "key"), true)),
  },

  {
    name: "JWT Decode",
    category: "Encryption / Encoding",
    description: "Decode a JSON Web Token (header and payload). Optionally verify an HS256/HS384/HS512 signature with a secret. Expiry claims are shown as dates.",
    args: [{ name: "secret", label: "HMAC secret (optional, for HS* verification)", type: "string", value: "", placeholder: "Leave empty to skip verification" }],
    run: async (input, args) => {
      const token = decodeUtf8(input).trim();
      const parts = token.split(".");
      if (parts.length !== 3) throw new Error("A JWT must have three Base64URL parts separated by dots (header.payload.signature).");
      let header: Record<string, unknown>;
      let payload: Record<string, unknown>;
      try {
        header = JSON.parse(decodeUtf8(fromBase64(parts[0]))) as Record<string, unknown>;
        payload = JSON.parse(decodeUtf8(fromBase64(parts[1]))) as Record<string, unknown>;
      } catch {
        throw new Error("JWT header or payload is not valid Base64URL-encoded JSON.");
      }
      if (!header || typeof header !== "object" || Array.isArray(header)) throw new Error("JWT header must be a JSON object.");
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("JWT payload must be a JSON object.");
      const signature = fromBase64(parts[2]);
      const alg = typeof header.alg === "string" ? header.alg : "(missing)";
      const secret = strArg(args, "secret");
      const lines: string[] = ["Header", "------", JSON.stringify(header, null, 2), "", "Payload", "-------", JSON.stringify(payload, null, 2), "", "Signature", "---------", `${toHex(signature)} (${signature.length} bytes)`, ""];

      const hashByAlg: Record<string, "SHA-256" | "SHA-384" | "SHA-512"> = { HS256: "SHA-256", HS384: "SHA-384", HS512: "SHA-512" };
      if (!secret) {
        lines.push(`Verification: not checked (no secret provided). Algorithm: ${alg}.`);
      } else if (alg === "none") {
        lines.push("Verification: FAILED. This token uses alg=none and has no cryptographic signature.");
      } else if (hashByAlg[alg]) {
        const expected = await hmacBytes(hashByAlg[alg], encodeUtf8(secret), encodeUtf8(`${parts[0]}.${parts[1]}`));
        const equal = expected.length === signature.length && expected.every((byte, i) => byte === signature[i]);
        lines.push(`Verification: ${equal ? "VALID" : "INVALID"} (${alg} with the provided secret).`);
      } else {
        lines.push(`Verification: not supported for algorithm "${alg}" in this browser-only build. Decode only.`);
      }

      const now = Math.floor(Date.now() / 1000);
      const claims: string[] = [];
      const dateClaims: Array<[string, string]> = [["iat", "issued at"], ["nbf", "not before"], ["exp", "expires"]]; 
      for (const [key, label] of dateClaims) {
        const value = payload[key];
        if (typeof value === "number") {
          const iso = new Date(value * 1000).toISOString();
          const status = key === "exp" ? (value <= now ? " (EXPIRED)" : " (still valid)") : key === "nbf" && value > now ? " (not yet valid)" : "";
          claims.push(`  ${key} (${label}): ${iso}${status}`);
        }
      }
      if (claims.length > 0) lines.push("", "Time claims (checked against this device's clock):", ...claims);
      return encodeUtf8(lines.join("\n"));
    },
  },
  hashOperation("MD5", "MD5", "Calculate the 128-bit MD5 digest. MD5 is broken for signatures and passwords; use it only for checksums and CTF work."),
  hashOperation("SHA-1", "SHA-1", "Calculate the 160-bit SHA-1 digest. SHA-1 is deprecated for signatures; use it for legacy checks and identification."),
  hashOperation("SHA-256", "SHA-256", "Calculate the 256-bit SHA-256 digest with Web Crypto."),
  hashOperation("SHA-384", "SHA-384", "Calculate the 384-bit SHA-384 digest with Web Crypto."),
  hashOperation("SHA-512", "SHA-512", "Calculate the 512-bit SHA-512 digest with Web Crypto."),
  {
    name: "HMAC",
    category: "Hashing",
    description: "Calculate a keyed HMAC signature. The key is treated as UTF-8 text.",
    args: [
      { name: "key", label: "Key (UTF-8)", type: "string", value: "", placeholder: "Secret key" },
      { name: "hash", label: "Hash", type: "option", value: "SHA-256", options: ["SHA-256", "SHA-1", "SHA-384", "SHA-512"] },
      hashOutputArg(),
    ],
    run: async (input, args) => {
      const hash = strArg(args, "hash", "SHA-256") as (typeof HMAC_HASHES)[number];
      const bytes = await hmacBytes(HMAC_HASHES.includes(hash) ? hash : "SHA-256", encodeUtf8(strArg(args, "key")), input);
      return encodeUtf8(formatHash(bytes, strArg(args, "output", "Hex")));
    },
  },
  {
    name: "CRC32",
    category: "Hashing",
    description: "Calculate the CRC-32 (IEEE 802.3) checksum used by zip, gzip and PNG.",
    args: [{ name: "output", label: "Output", type: "option", value: "Hex", options: ["Hex", "Decimal"] }],
    run: (input, args) => {
      const checksum = crc32(input);
      return encodeUtf8(strArg(args, "output", "Hex") === "Decimal" ? String(checksum) : checksum.toString(16).padStart(8, "0"));
    },
  },
  {
    name: "Gzip",
    category: "Compression",
    description: "Compress raw bytes with gzip (RFC 1952) using the browser Compression Streams API.",
    args: [],
    run: (input) => streamTransform(input, "gzip", false, "Gzip"),
  },
  {
    name: "Gunzip",
    category: "Compression",
    description: "Decompress gzip data back to raw bytes.",
    args: [],
    run: (input) => streamTransform(input, "gzip", true, "Gunzip"),
  },
  {
    name: "Deflate",
    category: "Compression",
    description: "Compress raw bytes with zlib-wrapped DEFLATE (RFC 1950).",
    args: [],
    run: (input) => streamTransform(input, "deflate", false, "Deflate"),
  },
  {
    name: "Inflate",
    category: "Compression",
    description: "Decompress zlib-wrapped DEFLATE data (RFC 1950).",
    args: [],
    run: (input) => streamTransform(input, "deflate", true, "Inflate"),
  },
  {
    name: "Parse X.509 Certificate",
    category: "Public Key",
    description: "Parse a PEM X.509 certificate and show version, serial, issuer, subject, validity dates, signature and public key details. No signature verification is done.",
    args: [],
    run: textOp((text) => {
      const { der, label } = pemOrBase64ToDer(text, "CERTIFICATE");
      if (label !== "CERTIFICATE" && !label.startsWith("raw")) {
        throw new Error(`Expected a CERTIFICATE PEM block, but found "${label}".`);
      }
      return formatCertificate(parseCertificateDer(der));
    }),
  },
  {
    name: "Public Key Fingerprint",
    category: "Public Key",
    description: "Hash a PEM certificate, public key or key block with SHA-256 and SHA-1 and format the fingerprints. This hashes the DER bytes of the given block.",
    args: [],
    run: async (input) => {
      const { der, label } = pemOrBase64ToDer(decodeUtf8(input));
      const sha256 = await digestBytes("SHA-256", der);
      const sha1 = await digestBytes("SHA-1", der);
      const colon = (bytes: Uint8Array) => toHex(bytes, ":", true);
      return encodeUtf8(
        [
          `Source block: ${label}`,
          `DER length: ${der.length.toLocaleString()} bytes`,
          "",
          `SHA-256 fingerprint: ${colon(sha256)}`,
          `SHA-256 raw hex:     ${toHex(sha256)}`,
          `SHA-256 Base64:      ${toBase64(sha256)}`,
          "",
          `SHA-1 fingerprint:   ${colon(sha1)}`,
        ].join("\n"),
      );
    },
  },
  {
    name: "PEM to Hex",
    category: "Public Key",
    description: "Decode the first PEM block (certificate, key, request or other) and show its DER bytes as hex.",
    args: [],
    run: textOp((text) => {
      const { der } = pemOrBase64ToDer(text);
      const lines: string[] = [];
      for (let i = 0; i < der.length; i += 16) lines.push(toHex(der.subarray(i, i + 16), " ", true));
      return lines.join("\n");
    }),
  },
  {
    name: "Magic",
    category: "Other",
    description: "Auto-detect common encodings and file types, then suggest a recipe (for example From Base64, From Hex, Gunzip or JWT Decode).",
    args: [],
    run: (input) => encodeUtf8(analyseMagic(input)),
  },
  {
    name: "Comment",
    category: "Other",
    description: "Leave the data unchanged and show a note in the recipe. Use it to document what each step does.",
    args: [{ name: "note", label: "Note", type: "text", value: "", placeholder: "Why is this step here?" }],
    run: (input) => input,
  },
  {
    name: "Generate Random Bytes",
    category: "Other",
    description: "Create cryptographically random bytes with crypto.getRandomValues and show them as hex, Base64 or raw bytes.",
    args: [
      { name: "length", label: "Number of bytes", type: "number", value: 16 },
      { name: "output", label: "Output", type: "option", value: "Hex", options: ["Hex", "Base64", "Raw bytes"] },
    ],
    run: (input, args) => {
      void input;
      const requested = Math.floor(numArg(args, "length", 16));
      if (!Number.isFinite(requested) || requested < 1 || requested > 1_000_000) throw new Error("Number of bytes must be between 1 and 1,000,000.");
      const bytes = new Uint8Array(requested);
      for (let offset = 0; offset < bytes.length; offset += 65_536) {
        crypto.getRandomValues(bytes.subarray(offset, Math.min(bytes.length, offset + 65_536)));
      }
      const output = strArg(args, "output", "Hex");
      if (output === "Base64") return encodeUtf8(toBase64(bytes));
      if (output === "Raw bytes") return bytes;
      return encodeUtf8(toHex(bytes));
    },
  },
  {
    name: "UUID",
    category: "Other",
    description: "Generate one or more random version 4 UUIDs.",
    args: [
      { name: "count", label: "How many", type: "number", value: 1 },
      { name: "uppercase", label: "Upper case", type: "boolean", value: false },
      { name: "braces", label: "Wrap in {braces}", type: "boolean", value: false },
    ],
    run: (input, args) => {
      void input;
      const count = Math.max(1, Math.min(1000, Math.floor(numArg(args, "count", 1))));
      const upper = boolArg(args, "uppercase");
      const braces = boolArg(args, "braces");
      const lines: string[] = [];
      for (let i = 0; i < count; i++) {
        let id: string;
        if (typeof crypto.randomUUID === "function") id = crypto.randomUUID();
        else {
          const bytes = crypto.getRandomValues(new Uint8Array(16));
          bytes[6] = (bytes[6] & 0x0f) | 0x40;
          bytes[8] = (bytes[8] & 0x3f) | 0x80;
          const hex = toHex(bytes);
          id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
        }
        if (upper) id = id.toUpperCase();
        if (braces) id = `{${id}}`;
        lines.push(id);
      }
      return encodeUtf8(lines.join("\n"));
    },
  },
];

import { fromBase64, toHex } from "./encoding";

interface Asn1Node {
  tag: number;
  start: number;
  contentStart: number;
  contentEnd: number;
  end: number;
}

const OID_NAMES: Record<string, string> = {
  "1.2.840.113549.1.1.1": "rsaEncryption",
  "1.2.840.113549.1.1.5": "sha1WithRSAEncryption",
  "1.2.840.113549.1.1.10": "RSASSA-PSS",
  "1.2.840.113549.1.1.11": "sha256WithRSAEncryption",
  "1.2.840.113549.1.1.12": "sha384WithRSAEncryption",
  "1.2.840.113549.1.1.13": "sha512WithRSAEncryption",
  "1.2.840.10045.2.1": "id-ecPublicKey",
  "1.2.840.10045.4.3.2": "ecdsa-with-SHA256",
  "1.2.840.10045.4.3.3": "ecdsa-with-SHA384",
  "1.2.840.10045.4.3.4": "ecdsa-with-SHA512",
  "1.3.101.112": "Ed25519",
  "2.5.4.3": "CN",
  "2.5.4.4": "SN",
  "2.5.4.5": "serialNumber",
  "2.5.4.6": "C",
  "2.5.4.7": "L",
  "2.5.4.8": "ST",
  "2.5.4.9": "street",
  "2.5.4.10": "O",
  "2.5.4.11": "OU",
  "2.5.4.12": "title",
  "2.5.4.42": "GN",
  "1.2.840.113549.1.9.1": "emailAddress",
};

export interface PemBlock {
  label: string;
  der: Uint8Array;
}

export function parsePemBlocks(text: string): PemBlock[] {
  const blocks: PemBlock[] = [];
  const regex = /-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const body = match[2].replace(/[^A-Za-z0-9+/=]/g, "");
    if (!body) continue;
    blocks.push({ label: match[1].trim(), der: fromBase64(body) });
  }
  return blocks;
}

function readNode(bytes: Uint8Array, offset: number, limit: number): Asn1Node {
  if (offset >= limit) throw new Error("Unexpected end of DER data.");
  const start = offset;
  const tag = bytes[offset++];
  if ((tag & 0x1f) === 0x1f) throw new Error("High-tag-number DER values are not supported.");
  if (offset >= limit) throw new Error("Truncated DER length.");
  let length = bytes[offset++];
  if (length & 0x80) {
    const count = length & 0x7f;
    if (count === 0 || count > 4) throw new Error("Unsupported DER length encoding.");
    if (offset + count > limit) throw new Error("Truncated DER length.");
    length = 0;
    for (let i = 0; i < count; i++) length = length * 256 + bytes[offset++];
  }
  const contentStart = offset;
  const contentEnd = contentStart + length;
  if (contentEnd > limit) throw new Error("DER value extends past the end of the buffer.");
  return { tag, start, contentStart, contentEnd, end: contentEnd };
}

function children(bytes: Uint8Array, node: Asn1Node): Asn1Node[] {
  const out: Asn1Node[] = [];
  let offset = node.contentStart;
  while (offset < node.contentEnd) {
    const child = readNode(bytes, offset, node.contentEnd);
    out.push(child);
    offset = child.end;
  }
  return out;
}

function decodeOid(bytes: Uint8Array, node: Asn1Node): string {
  const content = bytes.subarray(node.contentStart, node.contentEnd);
  if (content.length === 0) return "";
  const values: number[] = [];
  let value = 0;
  for (const byte of content) {
    value = value * 128 + (byte & 0x7f);
    if ((byte & 0x80) === 0) {
      values.push(value);
      value = 0;
    }
  }
  if (values.length === 0) return "";
  const first = values[0] < 40 ? 0 : values[0] < 80 ? 1 : 2;
  const second = first === 2 ? values[0] - 80 : values[0] - 40 * first;
  return [first, second, ...values.slice(1)].join(".");
}

function oidLabel(oid: string): string {
  const name = OID_NAMES[oid];
  return name ? `${name} (${oid})` : oid;
}

function decodeString(bytes: Uint8Array, node: Asn1Node): string {
  const content = bytes.subarray(node.contentStart, node.contentEnd);
  if (node.tag === 0x1e) {
    let out = "";
    for (let i = 0; i + 1 < content.length; i += 2) out += String.fromCharCode((content[i] << 8) | content[i + 1]);
    return out;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(content);
}

function decodeName(bytes: Uint8Array, node: Asn1Node): string {
  const parts: string[] = [];
  for (const rdn of children(bytes, node)) {
    for (const atv of children(bytes, rdn)) {
      const pair = children(bytes, atv);
      if (pair.length < 2) continue;
      const oid = decodeOid(bytes, pair[0]);
      parts.push(`${OID_NAMES[oid] ?? oid}=${decodeString(bytes, pair[1])}`);
    }
  }
  return parts.join(", ");
}

function decodeTime(bytes: Uint8Array, node: Asn1Node): { raw: string; iso: string; ms: number | null } {
  const raw = new TextDecoder("ascii").decode(bytes.subarray(node.contentStart, node.contentEnd));
  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;
  let second = 0;
  let match: RegExpExecArray | null = null;
  if (node.tag === 0x17) {
    match = /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?Z?$/.exec(raw);
    if (match) {
      const yy = parseInt(match[1], 10);
      year = yy >= 50 ? 1900 + yy : 2000 + yy;
    }
  } else if (node.tag === 0x18) {
    match = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(?:\.\d+)?Z?$/.exec(raw);
    if (match) year = parseInt(match[1], 10);
  }
  if (match) {
    month = parseInt(match[2], 10);
    day = parseInt(match[3], 10);
    hour = parseInt(match[4], 10);
    minute = parseInt(match[5], 10);
    second = parseInt(match[6] ?? "0", 10);
  }
  const ms = match ? Date.UTC(year, month - 1, day, hour, minute, second) : null;
  return { raw, iso: ms !== null && Number.isFinite(ms) ? new Date(ms).toISOString() : "unparseable", ms };
}

export interface CertificateInfo {
  version: string;
  serialNumber: string;
  signatureAlgorithm: string;
  issuer: string;
  subject: string;
  notBefore: { raw: string; iso: string };
  notAfter: { raw: string; iso: string };
  publicKeyAlgorithm: string;
  publicKeyHex: string;
  publicKeyBits: number;
  isCurrentlyValid: boolean | null;
}

export function parseCertificateDer(der: Uint8Array): CertificateInfo {
  const root = readNode(der, 0, der.length);
  if (root.tag !== 0x30) throw new Error("Certificate is not a DER SEQUENCE.");
  const rootChildren = children(der, root);
  if (rootChildren.length < 1 || rootChildren[0].tag !== 0x30) throw new Error("Certificate has no TBSCertificate.");
  const tbs = children(der, rootChildren[0]);
  let index = 0;
  let version = "v1";
  if (tbs[index]?.tag === 0xa0) {
    const versionChildren = children(der, tbs[index]);
    if (versionChildren[0]) version = `v${der[versionChildren[0].contentStart] + 1}`;
    index++;
  }
  const serialNode = tbs[index++];
  const sigAlgNode = tbs[index++];
  const issuerNode = tbs[index++];
  const validityNode = tbs[index++];
  const subjectNode = tbs[index++];
  const spkiNode = tbs[index++];
  if (!serialNode || !sigAlgNode || !issuerNode || !validityNode || !subjectNode || !spkiNode) throw new Error("Certificate is missing required fields.");

  const serialBytes = der.subarray(serialNode.contentStart, serialNode.contentEnd);
  const serialHex = toHex(serialBytes, ":", true);

  const sigAlgOid = children(der, sigAlgNode)[0];
  const signatureAlgorithm = sigAlgOid ? oidLabel(decodeOid(der, sigAlgOid)) : "unknown";

  const validity = children(der, validityNode);
  if (validity.length < 2) throw new Error("Certificate validity block is malformed.");
  const notBefore = decodeTime(der, validity[0]);
  const notAfter = decodeTime(der, validity[1]);

  const spkiChildren = children(der, spkiNode);
  let publicKeyAlgorithm = "unknown";
  let publicKeyHex = "";
  let publicKeyBits = 0;
  if (spkiChildren.length >= 2) {
    const algChildren = children(der, spkiChildren[0]);
    if (algChildren[0]) {
      const algOid = decodeOid(der, algChildren[0]);
      publicKeyAlgorithm = oidLabel(algOid);
      const curveNode = algChildren[1];
      if (curveNode) {
        const curve = curveNode.tag === 0x06 ? decodeOid(der, curveNode) : "(parameters present)";
        publicKeyAlgorithm += `, params: ${curve === "1.2.840.10045.3.1.7" ? "prime256v1 / P-256 (1.2.840.10045.3.1.7)" : curve}`;
      }
    }
    const bitString = spkiChildren[1];
    const keyBytes = der.subarray(bitString.contentStart + 1, bitString.contentEnd);
    publicKeyHex = toHex(keyBytes, ":", true);
    publicKeyBits = keyBytes.length * 8 - (der[bitString.contentStart] ?? 0);
  }

  const now = Date.now();
  const isCurrentlyValid = notBefore.ms !== null && notAfter.ms !== null ? now >= notBefore.ms && now <= notAfter.ms : null;

  return {
    version,
    serialNumber: serialHex,
    signatureAlgorithm,
    issuer: decodeName(der, issuerNode),
    subject: decodeName(der, subjectNode),
    notBefore: { raw: notBefore.raw, iso: notBefore.iso },
    notAfter: { raw: notAfter.raw, iso: notAfter.iso },
    publicKeyAlgorithm,
    publicKeyHex,
    publicKeyBits,
    isCurrentlyValid,
  };
}

export function formatCertificate(info: CertificateInfo): string {
  const lines = [
    "X.509 Certificate",
    "=================",
    `Version:              ${info.version}`,
    `Serial number:        ${info.serialNumber}`,
    `Signature algorithm:  ${info.signatureAlgorithm}`,
    `Issuer:               ${info.issuer}`,
    `Subject:              ${info.subject}`,
    `Not before:           ${info.notBefore.iso}  (${info.notBefore.raw})`,
    `Not after:            ${info.notAfter.iso}  (${info.notAfter.raw})`,
    `Currently valid:      ${info.isCurrentlyValid === null ? "unknown" : info.isCurrentlyValid ? "yes" : "no (outside validity period or expired)"}  [checked against this device's clock]`,
    `Public key algorithm: ${info.publicKeyAlgorithm}`,
    `Public key size:      ${info.publicKeyBits} bits`,
    "",
    "Subject Public Key Info (hex):",
    info.publicKeyHex,
    "",
    "Certificate fingerprint: use the \"Public Key Fingerprint\" operation and run it on the PEM text.",
  ];
  return lines.join("\n");
}

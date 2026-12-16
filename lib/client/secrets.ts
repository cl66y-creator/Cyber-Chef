"use client";

const SECRET_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "private key block", regex: /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/ },
  { label: "AWS access key ID", regex: /\b(?:AKIA|ASIA|AIDA|AROA)[0-9A-Z]{16}\b/ },
  { label: "OpenAI-style API key", regex: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}\b/ },
  { label: "GitHub token", regex: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/ },
  { label: "Slack token", regex: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/ },
  { label: "Google API key", regex: /\bAIza[0-9A-Za-z_-]{30,}\b/ },
  { label: "JSON Web Token", regex: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/ },
  { label: "password or secret assignment", regex: /(?:password|passwd|pwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token)\s*[:=]\s*["']?[^\s"'<>]{6,}/i },
];

/**
 * Client-side warning only: checks whether extracted text looks like it holds
 * credentials or keys. Nothing is logged or sent anywhere by this function.
 */
export function detectSecrets(text: string | undefined | null): string | null {
  if (!text) return null;
  const sample = text.slice(0, 200_000);
  for (const pattern of SECRET_PATTERNS) {
    if (pattern.regex.test(sample)) {
      return `This file may contain a ${pattern.label}. Redact secrets and credentials before sending it to the AI.`;
    }
  }
  return null;
}

import type { PublicConfig } from "../ai/types";

export type ProviderId = "openai" | "openrouter" | "groq" | "anthropic" | "openai-compatible";

const PROVIDER_DEFAULTS: Record<Exclude<ProviderId, "openai-compatible">, { baseUrl: string; model: string; label: string }> = {
  openai: { baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", label: "OpenAI" },
  openrouter: { baseUrl: "https://openrouter.ai/api/v1", model: "openai/gpt-4o-mini", label: "OpenRouter" },
  groq: { baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile", label: "Groq" },
  anthropic: { baseUrl: "https://api.anthropic.com/v1", model: "claude-sonnet-4-5", label: "Anthropic" },
};

function normalizeProvider(value: string | undefined): ProviderId {
  const raw = (value ?? "openai").trim().toLowerCase();
  if (raw === "openrouter") return "openrouter";
  if (raw === "groq") return "groq";
  if (raw === "anthropic" || raw === "claude") return "anthropic";
  if (raw === "openai-compatible" || raw === "compatible" || raw === "custom" || raw === "openai_compatible") return "openai-compatible";
  return "openai";
}

export function intEnv(name: string, fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

export function floatEnv(name: string, fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export interface Limits {
  maxFileSizeMb: number;
  maxTotalUploadMb: number;
  maxFilesPerMessage: number;
  maxFileTextChars: number;
  maxMessageChars: number;
  rateLimitMaxChat: number;
  rateLimitMaxUpload: number;
  rateLimitWindowMs: number;
  dailyRequestCap: number;
  maxOutputTokens: number;
  maxBodyBytes: number;
}

export function getLimits(): Limits {
  const maxFileSizeMb = floatEnv("MAX_FILE_SIZE_MB", 4, 0.1, 25);
  const maxTotalUploadMb = floatEnv("MAX_TOTAL_UPLOAD_MB", 4, 0.1, 25);
  return {
    maxFileSizeMb,
    maxTotalUploadMb,
    maxFilesPerMessage: intEnv("MAX_FILES_PER_MESSAGE", 5, 1, 10),
    maxFileTextChars: intEnv("MAX_FILE_TEXT_CHARS", 30_000, 500, 200_000),
    maxMessageChars: intEnv("MAX_MESSAGE_CHARS", 12_000, 500, 100_000),
    rateLimitMaxChat: intEnv("RATE_LIMIT_MAX_CHAT", 20, 0, 100_000),
    rateLimitMaxUpload: intEnv("RATE_LIMIT_MAX_UPLOAD", 30, 0, 100_000),
    rateLimitWindowMs: intEnv("RATE_LIMIT_WINDOW_SECONDS", 60, 5, 86_400) * 1000,
    dailyRequestCap: intEnv("DAILY_REQUEST_CAP", 200, 0, 1_000_000),
    maxOutputTokens: intEnv("LLM_MAX_OUTPUT_TOKENS", 1200, 64, 16_000),
    maxBodyBytes: 8 * 1024 * 1024,
  };
}

export interface LlmConfig {
  provider: ProviderId;
  providerLabel: string;
  model: string;
  /** Extra models tried in order when the primary one is rate limited or unavailable. */
  fallbackModels: string[];
  baseUrl: string;
  apiKey: string;
  configured: boolean;
  missing: string[];
  maxOutputTokens: number;
  vision: boolean;
}

function supportsVision(provider: ProviderId, model: string): boolean {
  const override = (process.env.LLM_VISION ?? "").trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(override)) return true;
  if (["0", "false", "no", "off"].includes(override)) return false;
  if (provider === "anthropic") return true;
  if (provider === "openrouter") return true;
  if (provider === "openai") return /^(gpt-4o|gpt-4\.1|gpt-4-turbo|gpt-5|o[134])/i.test(model);
  if (provider === "groq") return /(llama-4|maverick|scout|vision)/i.test(model);
  return false;
}

/** Read the LLM configuration from server env only. Never call this from client code. */
export function getLlmConfig(): LlmConfig {
  const provider = normalizeProvider(process.env.LLM_PROVIDER);
  const defaults = provider === "openai-compatible" ? null : PROVIDER_DEFAULTS[provider];
  const baseUrl = (process.env.LLM_BASE_URL?.trim() || defaults?.baseUrl || "").replace(/\/+$/, "");
  // LLM_MODEL may hold a comma-separated list: the first is primary, the rest are fallbacks.
  const modelList = [...new Set((process.env.LLM_MODEL ?? "").split(",").map((m) => m.trim()).filter(Boolean))];
  if (modelList.length === 0 && defaults?.model) modelList.push(defaults.model);
  const model = modelList[0] ?? "";
  const fallbackModels = modelList.slice(1);
  const apiKey = process.env.LLM_API_KEY?.trim() || "";
  const missing: string[] = [];
  if (!apiKey) missing.push("LLM_API_KEY");
  if (!baseUrl) missing.push("LLM_BASE_URL");
  if (!model) missing.push("LLM_MODEL");
  return {
    provider,
    providerLabel: defaults?.label ?? "OpenAI-compatible",
    model,
    fallbackModels,
    baseUrl,
    apiKey,
    configured: missing.length === 0,
    missing,
    maxOutputTokens: getLimits().maxOutputTokens,
    vision: supportsVision(provider, model),
  };
}

export function isAccessCodeRequired(): boolean {
  return Boolean(process.env.ACCESS_CODE && process.env.ACCESS_CODE.trim().length > 0);
}

export function getPublicConfig(): PublicConfig {
  const config = getLlmConfig();
  const limits = getLimits();
  return {
    configured: config.configured,
    provider: config.provider,
    providerLabel: config.providerLabel,
    accessCodeRequired: isAccessCodeRequired(),
    visionSupported: config.vision,
    limits: {
      maxMessageChars: limits.maxMessageChars,
      maxFilesPerMessage: limits.maxFilesPerMessage,
      maxFileSizeMb: limits.maxFileSizeMb,
      maxTotalUploadMb: limits.maxTotalUploadMb,
      maxFileTextChars: limits.maxFileTextChars,
    },
  };
}

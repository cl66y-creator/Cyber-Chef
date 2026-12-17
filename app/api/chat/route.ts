import { z } from "zod";
import { MODE_IDS, type ModeId } from "@/lib/ai/modes";
import { buildSystemPrompt } from "@/lib/ai/prompts";
import { getLlmConfig, getLimits, getPublicConfig } from "@/lib/server/config";
import { ApiProblem, errorResponse, getClientIp, problemFromUnknown, readJsonBody, requireAccess } from "@/lib/server/http";
import { openProviderStream, type IncomingTurn } from "@/lib/server/llm";
import { consumeDailyCap, consumeRateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/** GET /api/chat returns safe public configuration for the AI drawer. */
export async function GET() {
  return Response.json(getPublicConfig(), { headers: { "Cache-Control": "no-store" } });
}

function buildChatSchema() {
  const limits = getLimits();
  const argValue = z.union([z.string().max(4000), z.number(), z.boolean()]);
  const attachment = z.object({
    name: z.string().min(1).max(200),
    size: z.number().int().min(0).max(25 * 1024 * 1024),
    kind: z.enum(["text", "image"]),
    mime: z.string().max(100).optional(),
    text: z.string().max(limits.maxFileTextChars + 20).optional(),
    dataUrl: z
      .string()
      .max(16 * 1024 * 1024)
      .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/)
      .optional(),
    truncated: z.boolean().optional(),
    notice: z.string().max(500).optional(),
  });
  const message = z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string().max(limits.maxMessageChars),
    attachments: z.array(attachment).max(limits.maxFilesPerMessage).optional(),
  });
  return z.object({
    mode: z.enum(MODE_IDS),
    messages: z.array(message).min(1).max(40),
    accessCode: z.string().max(300).optional(),
  });
}

function friendlyValidationMessage(error: z.ZodError, limits: ReturnType<typeof getLimits>): string {
  const issue = error.issues[0];
  if (!issue) return "The request is not valid.";
  const path = issue.path.join(".");
  if (path.endsWith("content") && issue.code === "too_big") return `Your message is too long. The limit is ${limits.maxMessageChars.toLocaleString()} characters.`;
  if (path.includes("attachments") && issue.code === "too_big") return `You can attach up to ${limits.maxFilesPerMessage} files per message.`;
  if (path.includes("text") && issue.code === "too_big") return `An attachment is too long. Extracted text is limited to ${limits.maxFileTextChars.toLocaleString()} characters per file.`;
  if (path === "messages" && issue.code === "too_big") return "This conversation is too long. Start a new chat to continue.";
  if (path === "messages" && issue.code === "too_small") return "There is no message to send.";
  if (path === "mode") return "Unknown assistant mode.";
  return "The request is not valid. Check the message and attachments and try again.";
}

/** POST /api/chat streams a plain-text response from the configured LLM provider. */
export async function POST(request: Request) {
  try {
    const limits = getLimits();
    const ip = getClientIp(request);

    // 1. Per-IP rate limit first, so invalid requests and access-code guessing are also limited.
    const rate = consumeRateLimit("chat", ip, limits.rateLimitMaxChat, limits.rateLimitWindowMs);
    if (!rate.allowed) {
      throw new ApiProblem(429, "rate_limited", `Too many AI requests. Try again in ${rate.retryAfterSec} seconds.`, { retryAfterSec: rate.retryAfterSec });
    }

    // 2. Parse (bounded) JSON.
    const body = await readJsonBody(request, limits.maxBodyBytes);

    // 3. Optional access passcode (header x-access-code or body accessCode).
    if (body && typeof body === "object" && "accessCode" in body) {
      requireAccess(request, (body as { accessCode?: unknown }).accessCode);
    } else {
      requireAccess(request);
    }

    // 4. Strict validation, limits and types.
    const parsed = buildChatSchema().safeParse(body);
    if (!parsed.success) throw new ApiProblem(400, "invalid_request", friendlyValidationMessage(parsed.error, limits));
    const { mode, messages } = parsed.data;

    const last = messages[messages.length - 1];
    if (!last || last.role !== "user") throw new ApiProblem(400, "invalid_request", "The last message must come from the user.");

    // Server-side aggregate checks on top of the zod limits.
    let totalTextChars = 0;
    let totalImageBytes = 0;
    for (const message of messages) {
      totalTextChars += message.content.length;
      if (message.role === "assistant" && message.attachments && message.attachments.length > 0) {
        throw new ApiProblem(400, "invalid_request", "Only user messages can have attachments.");
      }
      for (const attachment of message.attachments ?? []) {
        if (attachment.kind === "text") {
          if (typeof attachment.text !== "string") throw new ApiProblem(400, "invalid_request", "A text attachment is missing its extracted text.");
          totalTextChars += attachment.text.length;
        } else {
          if (typeof attachment.dataUrl !== "string") throw new ApiProblem(400, "invalid_request", "An image attachment is missing its data.");
          const base64 = attachment.dataUrl.slice(attachment.dataUrl.indexOf(",") + 1);
          const bytes = Math.floor((base64.length * 3) / 4);
          if (bytes > Math.round(limits.maxFileSizeMb * 1024 * 1024)) {
            throw new ApiProblem(413, "file_too_large", `An image attachment is larger than the ${limits.maxFileSizeMb} MB per-file limit.`);
          }
          totalImageBytes += bytes;
        }
      }
    }
    if (totalImageBytes > Math.round(limits.maxTotalUploadMb * 1024 * 1024)) {
      throw new ApiProblem(413, "files_too_large", `Image attachments are larger than the ${limits.maxTotalUploadMb} MB total limit.`);
    }
    if (totalTextChars > 400_000) throw new ApiProblem(413, "payload_too_large", "This conversation is too large. Start a new chat or remove attachments.");

    // 5. Server configuration. The API key is read here and never sent to the client.
    const config = getLlmConfig();
    if (!config.configured) {
      throw new ApiProblem(
        503,
        "not_configured",
        `The AI assistant is not configured on the server. Add ${config.missing.join(", ")} to the server environment (see .env.example), then restart the server.`,
      );
    }
    if (totalImageBytes > 0 && !config.vision) {
      throw new ApiProblem(422, "vision_unsupported", "The configured AI model does not support image input. Remove the image or use a vision-capable model.");
    }

    // 6. Daily cap per IP (after validation so junk requests do not use up the quota).
    const daily = consumeDailyCap(ip, limits.dailyRequestCap);
    if (!daily.allowed) {
      throw new ApiProblem(429, "daily_cap_reached", "The daily AI request limit for this network has been reached. Try again after 00:00 UTC.", { retryAfterSec: daily.retryAfterSec });
    }

    // 7. Build the provider request. Keep the most recent turns to bound token use.
    const turns: IncomingTurn[] = messages.slice(-30).map((message) => ({
      role: message.role,
      content: message.content,
      attachments: message.attachments,
    }));
    const system = buildSystemPrompt(mode as ModeId);
    const { stream, provider } = await openProviderStream(config, system, turns, request.signal);

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache, no-store, no-transform",
        "X-Accel-Buffering": "no",
        "X-Content-Type-Options": "nosniff",
        "X-AI-Provider": provider,
      },
    });
  } catch (error) {
    return errorResponse(problemFromUnknown(error));
  }
}

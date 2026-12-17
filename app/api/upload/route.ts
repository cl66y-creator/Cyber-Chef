import { getLlmConfig, getLimits } from "@/lib/server/config";
import { processUploadedFiles } from "@/lib/server/files";
import { ApiProblem, errorResponse, getClientIp, problemFromUnknown, requireAccess } from "@/lib/server/http";
import { consumeRateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 30;
export const dynamic = "force-dynamic";

/**
 * POST /api/upload
 * multipart/form-data with one or more "files" fields.
 * Validates type by extension and magic bytes, extracts text from text/PDF/DOCX
 * in memory, and returns the processed attachments. Nothing is written to disk
 * or kept after the response.
 */
export async function POST(request: Request) {
  try {
    const limits = getLimits();
    const ip = getClientIp(request);

    const rate = consumeRateLimit("upload", ip, limits.rateLimitMaxUpload, limits.rateLimitWindowMs);
    if (!rate.allowed) {
      throw new ApiProblem(429, "rate_limited", `Too many uploads. Try again in ${rate.retryAfterSec} seconds.`, { retryAfterSec: rate.retryAfterSec });
    }

    requireAccess(request);

    const maxTotalBytes = Math.round(limits.maxTotalUploadMb * 1024 * 1024);
    const declared = Number(request.headers.get("content-length") ?? "0");
    // Multipart boundaries add a little overhead. Allow 512 KB for that only.
    if (Number.isFinite(declared) && declared > maxTotalBytes + 512 * 1024) {
      throw new ApiProblem(413, "files_too_large", `The upload is too large. The limit is ${limits.maxTotalUploadMb} MB per request.`);
    }

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new ApiProblem(400, "invalid_upload", "Could not read the upload. Send the files as multipart/form-data.");
    }

    const entries = [...form.getAll("files"), ...form.getAll("file")];
    const files = entries.filter((entry): entry is File => typeof entry === "object" && entry !== null && typeof (entry as File).arrayBuffer === "function");
    if (files.length === 0) throw new ApiProblem(400, "no_files", "No files were received. Choose at least one file.");
    if (files.length > limits.maxFilesPerMessage) {
      throw new ApiProblem(400, "too_many_files", `You can attach up to ${limits.maxFilesPerMessage} files per message.`);
    }

    const config = getLlmConfig();
    const processed = await processUploadedFiles(files, { vision: config.vision });

    return Response.json({ files: processed }, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(problemFromUnknown(error));
  }
}

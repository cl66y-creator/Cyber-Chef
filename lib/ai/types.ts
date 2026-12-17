import type { ModeId } from "./modes";

/** An attachment after upload processing. Text is extracted on the server. */
export interface ChatAttachment {
  /** Local id used by the UI. */
  id: string;
  name: string;
  size: number;
  kind: "text" | "image";
  mime?: string;
  /** Extracted text for text, PDF and DOCX files (already truncated by the server). */
  text?: string;
  /** Data URL for images. */
  dataUrl?: string;
  /** True when the server truncated the extracted text. */
  truncated?: boolean;
  /** Human-readable notice, for example about truncation. */
  notice?: string;
  /** Client-side warning when the text seems to contain secrets. Set by the UI. */
  secretWarning?: string;
  /** Upload UI state (never sent to the chat API). */
  status?: "uploading" | "ready" | "error";
  progress?: number;
  error?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  attachments?: ChatAttachment[];
  createdAt: string;
  mode?: ModeId;
  error?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  mode: ModeId;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface PublicConfig {
  configured: boolean;
  provider: string;
  providerLabel: string;
  accessCodeRequired: boolean;
  visionSupported: boolean;
  limits: {
    maxMessageChars: number;
    maxFilesPerMessage: number;
    maxFileSizeMb: number;
    maxTotalUploadMb: number;
    maxFileTextChars: number;
  };
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    retryAfterSec?: number;
  };
}

/** File record returned by POST /api/upload. */
export interface ProcessedFile {
  name: string;
  size: number;
  kind: "text" | "image";
  mime: string;
  text?: string;
  dataUrl?: string;
  truncated?: boolean;
  notice?: string;
  chars?: number;
}

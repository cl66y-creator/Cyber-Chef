"use client";

import { AlertTriangle, FileText, Image as ImageIcon, Loader2, X } from "lucide-react";
import type { ChatAttachment } from "@/lib/ai/types";
import { formatBytes } from "@/lib/utils";

interface AttachmentBarProps {
  attachments: ChatAttachment[];
  onRemove: (id: string) => void;
  disabled?: boolean;
}

/** Attachment chips with name, size, upload progress, warnings and a remove button. */
export default function AttachmentBar({ attachments, onRemove, disabled = false }: AttachmentBarProps) {
  if (attachments.length === 0) return null;
  const warnings = attachments.filter((a) => a.status === "ready" && a.secretWarning);
  return (
    <div className="flex flex-col gap-1.5" aria-label="Attached files">
      <ul className="flex flex-wrap gap-1.5">
        {attachments.map((attachment) => {
          const uploading = attachment.status === "uploading";
          const error = attachment.status === "error";
          const Icon = attachment.kind === "image" ? ImageIcon : FileText;
          return (
            <li
              key={attachment.id}
              className={`flex min-w-0 max-w-full items-center gap-1.5 rounded-md border px-2 py-1 text-[11.5px] ${
                error ? "border-[var(--danger)] bg-[var(--danger-soft)]" : "border-[var(--border)] bg-[var(--panel-alt)]"
              }`}
              title={error ? attachment.error : attachment.notice ?? attachment.name}
            >
              {uploading ? <Loader2 size={13} className="shrink-0 animate-spin text-[var(--accent)]" aria-hidden="true" /> : <Icon size={13} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />}
              <span className="truncate font-medium text-[var(--text-strong)]" style={{ maxWidth: 150 }}>
                {attachment.name}
              </span>
              <span className="shrink-0 text-[10.5px] text-[var(--muted)]">{formatBytes(attachment.size)}</span>
              {uploading && <span className="shrink-0 text-[10.5px] tabular-nums text-[var(--accent)]">{Math.round(attachment.progress ?? 0)}%</span>}
              {(attachment.secretWarning || attachment.truncated) && !error && (
                <AlertTriangle size={13} className="shrink-0 text-[var(--warning)]" aria-label={attachment.secretWarning ?? "File truncated"} />
              )}
              {error && <AlertTriangle size={13} className="shrink-0 text-[var(--danger)]" aria-label="Upload failed" />}
              <button
                type="button"
                onClick={() => onRemove(attachment.id)}
                disabled={disabled}
                className="ml-0.5 inline-flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--danger)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
                aria-label={`Remove ${attachment.name}`}
                title={disabled ? "Stop the current response before removing files" : `Remove ${attachment.name}`}
              >
                <X size={12} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
      {warnings.length > 0 && (
        <div className="space-y-0.5" role="status">
          {warnings.map((attachment) => (
            <p key={attachment.id} className="flex items-start gap-1.5 text-[11px] leading-snug text-[var(--warning)]">
              <AlertTriangle size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                <strong className="font-semibold">{attachment.name}:</strong> {attachment.secretWarning}
              </span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

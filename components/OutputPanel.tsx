"use client";

import { AlertTriangle, ArrowLeft, CircleDot, Clock, Info, Type, WrapText } from "lucide-react";
import { cn, countLines } from "@/lib/utils";

interface OutputPanelProps {
  text: string;
  binary: boolean;
  note: string | null;
  bakeTimeMs: number;
  error: { message: string; op: string | null } | null;
  paused: boolean;
  lineEndings: "LF" | "CRLF";
  maximized: boolean;
  onSave: () => void;
  onCopy: () => void;
  onReplaceInput: () => void;
  onToggleMaximize: () => void;
}

/** Output panel: read-only monospaced result, info/error banners and status bar with bake time. */
export default function OutputPanel({
  text,
  note,
  bakeTimeMs,
  error,
  paused,
  lineEndings,
  maximized,
  onSave,
  onCopy,
  onReplaceInput,
  onToggleMaximize,
}: OutputPanelProps) {
  const chars = text.length;
  const lines = countLines(text);

  return (
    <section className="flex h-full min-h-0 min-w-0 flex-col bg-[var(--panel)]" aria-label="Output">
      <div className="panel-header">
        <h2 className="panel-title">Output</h2>
        <div className="flex items-center gap-0.5">
          <button type="button" className="icon-btn" onClick={onSave} aria-label="Save output to file" title="Save output to file">
            <span className="gi gi-floppy-disk" aria-hidden="true" />
          </button>
          <button type="button" className="icon-btn" onClick={onCopy} aria-label="Copy output to clipboard" title="Copy output to clipboard">
            <span className="gi gi-copy" aria-hidden="true" />
          </button>
          <button type="button" className="icon-btn" onClick={onReplaceInput} aria-label="Replace input with output" title="Replace input with output">
            <span className="gi gi-open" aria-hidden="true" />
          </button>
          <button
            type="button"
            className={cn("icon-btn", maximized && "text-[var(--accent)]!")}
            onClick={onToggleMaximize}
            aria-label={maximized ? "Restore Input and Output layout" : "Maximise output"}
            aria-pressed={maximized}
            title={maximized ? "Restore Input and Output layout" : "Maximise output"}
          >
            <span className={maximized ? "gi gi-resize-small" : "gi gi-resize-full"} aria-hidden="true" />
          </button>
        </div>
      </div>

      {error && (
        <div className="banner banner-error" role="alert">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">
            <strong className="font-semibold">Bake error{error.op ? ` in ${error.op}` : ""}:</strong> {error.message}
          </span>
        </div>
      )}
      {!error && paused && (
        <div className="banner banner-warning" role="status">
          <CircleDot size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0">Paused at a breakpoint. Press STEP to run the next operation, or BAKE to run the whole recipe.</span>
        </div>
      )}
      {note && (
        <div className="banner banner-info" role="status">
          <Info size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0">{note}</span>
        </div>
      )}

      <div className="relative min-h-0 flex-1">
        <textarea
          value={text}
          readOnly
          className="editor-text h-full w-full resize-none overflow-auto whitespace-pre bg-[var(--input-bg)] px-2.5 py-2 font-mono text-[var(--text)] outline-none"
          wrap="off"
          spellCheck={false}
          aria-label="Output data"
          aria-readonly="true"
        />
      </div>

      <footer className="flex h-[21px] shrink-0 items-center justify-between gap-2 border-t border-[#ddd] bg-[#fafafa] px-2 text-[10.5px] text-[#555]">
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex items-center gap-1.5 tabular-nums" title={`${chars.toLocaleString()} characters`}>
            <span className="font-mono text-[10px] font-semibold leading-none tracking-tight" aria-hidden="true">
              abc
            </span>
            <span>{chars.toLocaleString()}</span>
            <span className="sr-only">characters</span>
          </span>
          <span className="inline-flex items-center gap-1.5 tabular-nums" title={`${lines.toLocaleString()} lines`}>
            <WrapText size={13} aria-hidden="true" />
            <span>{lines.toLocaleString()}</span>
            <span className="sr-only">lines</span>
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="inline-flex items-center gap-1.5 tabular-nums" title="Time taken for the last bake">
            <Clock size={12} aria-hidden="true" />
            <span>{Math.max(1, Math.round(bakeTimeMs))}ms</span>
            <span className="sr-only">bake time</span>
          </span>
          <span className="inline-flex items-center gap-1.5" title="Output is treated as raw bytes; text is UTF-8">
            <Type size={12} aria-hidden="true" />
            <span>Raw Bytes</span>
          </span>
          <span className="inline-flex items-center gap-1" title="Current line-ending setting">
            <ArrowLeft size={12} aria-hidden="true" />
            <span>{lineEndings}</span>
          </span>
        </div>
      </footer>
    </section>
  );
}

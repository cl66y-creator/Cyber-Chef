"use client";

import { useEffect, useRef } from "react";
import { Settings, X } from "lucide-react";

export interface WorkbenchOptions {
  theme: "light" | "dark";
  fontSize: "small" | "medium" | "large";
  autoBakeDefault: boolean;
  lineEndings: "LF" | "CRLF";
  updateNotifications: boolean;
}

export const DEFAULT_OPTIONS: WorkbenchOptions = {
  theme: "light",
  fontSize: "medium",
  autoBakeDefault: true,
  lineEndings: "LF",
  updateNotifications: false,
};

interface OptionsModalProps {
  open: boolean;
  options: WorkbenchOptions;
  onChange: (next: WorkbenchOptions) => void;
  onClose: () => void;
}

export default function OptionsModal({ open, options, onChange, onClose }: OptionsModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), select:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable || focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  const patch = (changes: Partial<WorkbenchOptions>) => onChange({ ...options, ...changes });

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4" role="presentation">
      <button type="button" className="absolute inset-0 cursor-default bg-black/35" aria-label="Close options" onClick={onClose} tabIndex={-1} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="options-title"
        className="relative z-10 max-h-[90dvh] w-full max-w-[460px] overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--panel)] text-[var(--text)] shadow-[var(--shadow)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
          <h2 id="options-title" className="flex items-center gap-2 text-[16px] font-bold text-[var(--text-strong)]">
            <Settings size={17} className="text-[var(--accent)]" aria-hidden="true" />
            Options
          </h2>
          <button ref={closeRef} type="button" onClick={onClose} className="icon-btn" aria-label="Close options" title="Close (Esc)">
            <X size={17} aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-5 px-5 py-4 text-[13px]">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="font-semibold text-[var(--text-strong)]">Theme</span>
              <select className="field-input" value={options.theme} onChange={(event) => patch({ theme: event.target.value === "dark" ? "dark" : "light" })}>
                <option value="light">Light (default)</option>
                <option value="dark">Dark</option>
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-semibold text-[var(--text-strong)]">Font size</span>
              <select
                className="field-input"
                value={options.fontSize}
                onChange={(event) => patch({ fontSize: event.target.value === "small" ? "small" : event.target.value === "large" ? "large" : "medium" })}
              >
                <option value="small">Small</option>
                <option value="medium">Medium (default)</option>
                <option value="large">Large</option>
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-semibold text-[var(--text-strong)]">Line endings</span>
              <select
                className="field-input"
                value={options.lineEndings}
                onChange={(event) => patch({ lineEndings: event.target.value === "CRLF" ? "CRLF" : "LF" })}
              >
                <option value="LF">LF (Unix, macOS)</option>
                <option value="CRLF">CRLF (Windows)</option>
              </select>
            </label>
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--panel-alt)] p-3">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
              checked={options.autoBakeDefault}
              onChange={(event) => patch({ autoBakeDefault: event.target.checked })}
            />
            <span>
              <span className="block font-semibold text-[var(--text-strong)]">Auto Bake by default</span>
              <span className="block text-[12px] leading-snug text-[var(--muted)]">Turn on Auto Bake now and for future visits. Changes to the recipe or input re-run immediately.</span>
            </span>
          </label>

          <label className="flex cursor-not-allowed items-start gap-2.5 rounded-lg border border-dashed border-[var(--border)] p-3 opacity-80">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--accent)]" checked={false} disabled readOnly />
            <span>
              <span className="block font-semibold text-[var(--text-strong)]">Update notifications</span>
              <span className="block text-[12px] leading-snug text-[var(--muted)]">Off. This version does not check for updates in the background.</span>
            </span>
          </label>

          <p className="text-[12px] leading-relaxed text-[var(--muted)]">
            Settings are stored in this browser only. No account is needed.
          </p>
        </div>

        <div className="flex justify-end border-t border-[var(--border)] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-[var(--accent)] px-4 py-1.5 text-[13px] font-semibold text-white transition-colors hover:bg-[var(--accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

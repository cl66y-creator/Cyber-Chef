"use client";

import { useRef, useState, type ChangeEvent, type DragEvent, type KeyboardEvent } from "react";
import { ArrowLeft, Type, WrapText, X } from "lucide-react";
import { cn, countLines } from "@/lib/utils";

export interface InputTab {
  id: string;
  name: string;
  value: string;
}

interface InputPanelProps {
  tabs: InputTab[];
  activeTabId: string;
  value: string;
  lineEndings: "LF" | "CRLF";
  layout: "vertical" | "horizontal";
  onSelectTab: (id: string) => void;
  onAddTab: () => void;
  onCloseTab: (id: string) => void;
  onChange: (value: string) => void;
  onClear: () => void;
  onOpenFile: (file: File, asNewTab: boolean) => void;
  onDropFiles: (files: File[]) => void;
  onLineEndingsChange: (lineEndings: "LF" | "CRLF") => void;
  onToggleLayout: () => void;
}

const INPUT_FILE_ACCEPT = ".txt,.log,.md,.csv,.json,.xml,.yaml,.yml,.conf,.ini,.py,.js,.sh,.ps1,.html,.css,.sql,.ts,.tsx,.jsx,text/plain,text/markdown,text/csv,application/json,application/xml";

/** Input panel: multi-tab monospaced editor with file loading, drag-and-drop and status bar. */
export default function InputPanel({
  tabs,
  activeTabId,
  value,
  lineEndings,
  layout,
  onSelectTab,
  onAddTab,
  onCloseTab,
  onChange,
  onClear,
  onOpenFile,
  onDropFiles,
  onLineEndingsChange,
  onToggleLayout,
}: InputPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const openModeRef = useRef<"new" | "current">("new");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const dragDepth = useRef(0);
  const [dragOver, setDragOver] = useState(false);

  const triggerFilePicker = (mode: "new" | "current") => {
    openModeRef.current = mode;
    fileInputRef.current?.click();
  };

  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) onOpenFile(file, openModeRef.current === "new");
    event.target.value = "";
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Tab" && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      const el = event.currentTarget;
      const start = el.selectionStart ?? value.length;
      const end = el.selectionEnd ?? value.length;
      onChange(`${value.slice(0, start)}  ${value.slice(end)}`);
      requestAnimationFrame(() => {
        textareaRef.current?.setSelectionRange(start + 2, start + 2);
      });
    }
  };

  const onDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!Array.from(event.dataTransfer.types).includes("Files")) return;
    dragDepth.current += 1;
    setDragOver(true);
  };
  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (Array.from(event.dataTransfer.types).includes("Files")) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    }
  };
  const onDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!Array.from(event.dataTransfer.types).includes("Files")) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragOver(false);
  };
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    const files = Array.from(event.dataTransfer.files ?? []);
    if (files.length === 0) return;
    event.preventDefault();
    dragDepth.current = 0;
    setDragOver(false);
    onDropFiles(files);
  };

  const chars = value.length;
  const lines = countLines(value);

  return (
    <section className="flex h-full min-h-0 min-w-0 flex-col bg-[var(--panel)]" aria-label="Input">
      <div className="panel-header">
        <h2 className="panel-title">Input</h2>
        <div className="flex items-center gap-0.5">
          <button type="button" className="icon-btn" onClick={onAddTab} aria-label="Add new input tab" title="Add new input tab">
            <span className="gi gi-plus text-[21px]" aria-hidden="true" />
          </button>
          <button type="button" className="icon-btn" onClick={() => triggerFilePicker("new")} aria-label="Open file as input in a new tab" title="Open file as input (new tab)">
            <span className="gi gi-folder-open" aria-hidden="true" />
          </button>
          <button type="button" className="icon-btn" onClick={() => triggerFilePicker("current")} aria-label="Load file into current input" title="Load file into current input">
            <span className="gi gi-open-file" aria-hidden="true" />
          </button>
          <button type="button" className="icon-btn" onClick={onClear} aria-label="Clear input" title="Clear input">
            <span className="gi gi-trash" aria-hidden="true" />
          </button>
          <button
            type="button"
            className={cn("icon-btn", layout === "horizontal" && "text-[var(--accent)]!")}
            onClick={onToggleLayout}
            aria-label={layout === "vertical" ? "Switch to side-by-side Input and Output" : "Switch to stacked Input and Output"}
            aria-pressed={layout === "horizontal"}
            title={layout === "vertical" ? "Switch layout: side-by-side Input and Output" : "Switch layout: stacked Input and Output"}
          >
            <span className="gi gi-th-large" aria-hidden="true" />
          </button>
        </div>
        <input ref={fileInputRef} type="file" accept={INPUT_FILE_ACCEPT} className="hidden" onChange={handleFileInput} tabIndex={-1} aria-hidden="true" />
      </div>

      {tabs.length > 1 && (
        <div className="flex shrink-0 items-end gap-0.5 overflow-x-auto border-b border-[var(--border)] bg-[var(--panel-alt)] px-1.5 pt-1.5" role="tablist" aria-label="Input tabs">
          {tabs.map((tab) => {
            const active = tab.id === activeTabId;
            return (
              <div
                key={tab.id}
                className={cn(
                  "group/tab flex max-w-[190px] shrink-0 items-center gap-1 rounded-t-md border border-b-0 px-2.5 py-1.5 text-[12px] transition-colors",
                  active ? "border-[var(--border)] bg-[var(--panel)] text-[var(--text-strong)]" : "border-transparent bg-transparent text-[var(--muted)] hover:bg-[var(--hover)]",
                )}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  tabIndex={active ? 0 : -1}
                  onClick={() => onSelectTab(tab.id)}
                  onAuxClick={(event) => {
                    if (event.button === 1 && tabs.length > 1) onCloseTab(tab.id);
                  }}
                  className="min-w-0 flex-1 truncate text-left font-medium focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                  title={tab.name}
                >
                  {tab.name}
                </button>
                {tabs.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onCloseTab(tab.id)}
                    aria-label={`Close ${tab.name}`}
                    title={`Close ${tab.name}`}
                    className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-[var(--faint)] hover:bg-[var(--hover)] hover:text-[var(--danger)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                  >
                    <X size={11} aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}
          <button
            type="button"
            onClick={onAddTab}
            className="mb-1 ml-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            aria-label="Add new input tab"
            title="Add new input tab"
          >
            <span className="gi gi-plus text-[15px]" aria-hidden="true" />
          </button>
        </div>
      )}

      <div
        className="relative min-h-0 flex-1"
        onDragEnter={onDragEnter}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          className="editor-text h-full w-full resize-none overflow-auto whitespace-pre bg-[var(--input-bg)] px-2.5 py-2 font-mono text-[var(--text)] outline-none placeholder:text-[var(--faint)] focus-visible:ring-0"
          wrap="off"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          aria-label="Input data"
          placeholder=""
        />
        {dragOver && (
          <div className="pointer-events-none absolute inset-2 z-10 flex items-center justify-center rounded-lg border-2 border-dashed border-[var(--accent)] bg-[var(--accent-soft)]/95 px-4 text-center text-[13px] font-semibold text-[var(--accent)]">
            Drop files to open them as input tabs
          </div>
        )}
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
          <span className="inline-flex items-center gap-1.5" title="Input encoding: raw bytes (UTF-8 text is converted to bytes)">
            <Type size={12} aria-hidden="true" />
            <span>Raw Bytes</span>
          </span>
          <label className="inline-flex items-center gap-1" title="Line endings used when inserting or converting text">
            <ArrowLeft size={12} aria-hidden="true" />
            <span className="sr-only">Line endings</span>
            <select
              className="footer-select"
              value={lineEndings}
              onChange={(event) => onLineEndingsChange(event.target.value === "CRLF" ? "CRLF" : "LF")}
              aria-label="Line endings"
            >
              <option value="LF">LF</option>
              <option value="CRLF">CRLF</option>
            </select>
          </label>
        </div>
      </footer>
    </section>
  );
}

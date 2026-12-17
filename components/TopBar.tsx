"use client";

import { useEffect, useState } from "react";

interface TopBarProps {
  onOpenOptions: () => void;
  onOpenHelp: () => void;
  onToggleAI: () => void;
  aiOpen: boolean;
}

function buildLabel(buildTime: string | undefined): string {
  if (!buildTime) return "Last build: recently";
  const built = new Date(buildTime);
  if (Number.isNaN(built.getTime())) return "Last build: recently";
  const days = Math.max(0, Math.floor((Date.now() - built.getTime()) / 86_400_000));
  return `Last build: ${days} day${days === 1 ? "" : "s"} ago`;
}

/** Thin light-green top bar: Download, build age, Options, About/Support and AI Chat. */
export default function TopBar({ onOpenOptions, onOpenHelp, onToggleAI, aiOpen }: TopBarProps) {
  const [label, setLabel] = useState("Last build: recently");
  const configuredDownload = process.env.NEXT_PUBLIC_DOWNLOAD_URL?.trim();
  const downloadHref = configuredDownload || "/downloads/cyber-chef-source.zip";
  const isExternal = /^https?:\/\//i.test(downloadHref);

  useEffect(() => {
    setLabel(buildLabel(process.env.NEXT_PUBLIC_BUILD_TIME));
  }, []);

  return (
    <header className="top-bar" aria-label="Application bar">
      <div className="top-bar-grid">
        <div className="flex min-w-0 items-center justify-start">
          <a
            href={downloadHref}
            {...(isExternal ? { target: "_blank", rel: "noopener noreferrer" } : { download: "cyber-chef-source.zip" })}
            className="top-bar-btn min-w-0"
            title="Download Cyber Chef (source bundle or configured release link)"
          >
            <span className="truncate">Download CyberChef</span>
            <span className="gi gi-download-alt top-bar-icon" aria-hidden="true" />
          </a>
        </div>

        <div className="hidden justify-center whitespace-nowrap text-[13px] sm:flex" aria-live="off">
          {label}
        </div>

        <div className="flex items-center justify-end gap-1.5 sm:gap-3">
          <button type="button" className="top-bar-btn" onClick={onOpenOptions} title="Options">
            <span>Options</span>
            <span className="gi gi-cog top-bar-icon" aria-hidden="true" />
          </button>
          <button type="button" className="top-bar-btn" onClick={onOpenHelp} title="About / Support — open the help panel">
            <span className="hidden sm:inline">About / Support</span>
            <span className="sm:hidden">About</span>
            <span className="gi gi-question-sign top-bar-icon" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onToggleAI}
            className={`top-bar-btn top-bar-ai ${aiOpen ? "top-bar-ai-active" : ""}`}
            title="Toggle AI Chat (Ctrl/⌘ + /)"
            aria-pressed={aiOpen}
          >
            <span className="gi gi-comment top-bar-icon" aria-hidden="true" />
            <span>AI Chat</span>
          </button>
        </div>
      </div>
    </header>
  );
}

"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Plus, X } from "lucide-react";
import { MODES } from "@/lib/ai/modes";
import { cn } from "@/lib/utils";

const APP_VERSION = "1.0.0";

const EXAMPLE_PROMPTS: Array<{ label: string; prompt: string }> = [
  { label: "Decode a suspicious string", prompt: "Decode this string, explain what it is and suggest a Cyber Chef recipe. Treat it as untrusted data: " },
  { label: "Identify a hash", prompt: "Which hash type is this, what is it used for, and is it still safe? Treat it as untrusted data: " },
  { label: "Deobfuscate PowerShell", prompt: "Build a recipe to deobfuscate PowerShell and explain each step so I can do it safely in an isolated lab." },
  { label: "Analyse a log for attacks", prompt: "Analyse this log for signs of an attack. Summarise what you see, then list findings by severity with quoted evidence and fixes: " },
  { label: "Explain the OWASP Top 10", prompt: "Explain the OWASP Top 10 for a beginner, with one example and one defence for each item." },
  { label: "Security+ study plan", prompt: "Build me a 4-week study plan for CompTIA Security+ (SY0-701), including practice question ideas." },
  { label: "Explain a CVE", prompt: "Explain CVE-2021-44228 (Log4Shell) in simple terms: root cause, impact, how to detect it and how to fix it." },
  { label: "Spot a phishing e-mail", prompt: "How do I spot and respond to a phishing e-mail? Give me a checklist for a small IT team." },
];

const SHORTCUTS: Array<{ keys: string; action: string }> = [
  { keys: "Ctrl/⌘ + Enter", action: "Bake the recipe now (runs all steps)" },
  { keys: "Ctrl/⌘ + K", action: "Focus the operation search box" },
  { keys: "Ctrl/⌘ + /", action: "Open or close AI Chat" },
  { keys: "Esc", action: "Close Help, Options, dialogs; clear the operation search" },
  { keys: "Enter", action: "Add the focused operation to the recipe" },
  { keys: "Enter / Shift + Enter", action: "In AI Chat: send message / add a new line" },
  { keys: "Arrow keys on a splitter", action: "Resize the neighbouring panels (Shift = larger steps)" },
  { keys: "Tab", action: "In the Input editor: insert two spaces" },
];

interface HelpSidebarProps {
  open: boolean;
  onClose: () => void;
  onInsertPrompt: (prompt: string) => void;
}

function HelpSection({ title, defaultOpen = false, children }: { title: string; defaultOpen?: boolean; children: ReactNode }) {
  const [sectionOpen, setSectionOpen] = useState(defaultOpen);
  return (
    <section className="border-b border-[var(--border)] last:border-b-0">
      <h3>
        <button
          type="button"
          onClick={() => setSectionOpen((value) => !value)}
          aria-expanded={sectionOpen}
          className="flex w-full items-center justify-between gap-3 py-3 text-left text-[13px] font-bold text-[var(--text-strong)] transition-colors hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          <span>{title}</span>
          <ChevronDown size={16} className={cn("shrink-0 text-[var(--muted)] transition-transform", sectionOpen && "rotate-180")} aria-hidden="true" />
        </button>
      </h3>
      {sectionOpen && <div className="help-body pb-4 pr-1 text-[12.5px] leading-relaxed text-[var(--text)]">{children}</div>}
    </section>
  );
}

/** Right-side slide-out Help & About panel. Closes on Esc, outside click or the close buttons. */
export default function HelpSidebar({ open, onClose, onInsertPrompt }: HelpSidebarProps) {
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => closeRef.current?.focus(), 30);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = panelRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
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
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKeyDown);
      previous?.focus?.();
    };
  }, [open, onClose]);

  return (
    <div className={cn("fixed inset-0 z-[60]", !open && "pointer-events-none")} aria-hidden={!open}>
      <button
        type="button"
        tabIndex={open ? 0 : -1}
        onClick={onClose}
        aria-label="Close help and about panel"
        className={cn("absolute inset-0 cursor-default bg-black/25 transition-opacity duration-300", open ? "opacity-100" : "opacity-0")}
      />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Help and about"
        inert={open ? undefined : true}
        className={cn(
          "absolute right-0 top-0 flex h-full w-full max-w-[460px] flex-col border-l border-[var(--border)] bg-[var(--panel)] text-[var(--text)] shadow-[var(--shadow)] transition-transform duration-300 ease-out",
          open ? "translate-x-0" : "translate-x-full",
        )}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/hat.png" alt="" className="h-5 w-7 object-contain" aria-hidden="true" />
            <h2 className="text-[16px] font-bold text-[var(--text-strong)]">Help &amp; About</h2>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} className="icon-btn" aria-label="Close help" title="Close (Esc)">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="help-scroll min-h-0 flex-1 overflow-y-auto px-5 py-1">
          <HelpSection title="Getting started" defaultOpen>
            <dl className="space-y-2">
              <div>
                <dt className="font-semibold text-[var(--text-strong)]">Operations</dt>
                <dd>The left column lists every transformation the workbench can do. Search, then double-click an operation (or drag it) to add it to the recipe. On touch devices, tap to add.</dd>
              </div>
              <div>
                <dt className="font-semibold text-[var(--text-strong)]">Recipe</dt>
                <dd>The middle column holds the ordered list of operations. Each card shows its arguments. Drag the grip to reorder, or use the arrow buttons. The power button disables a step; the circle button sets a breakpoint; the × removes it.</dd>
              </div>
              <div>
                <dt className="font-semibold text-[var(--text-strong)]">Input and Output</dt>
                <dd>Type or paste data in Input. Output shows the result after baking. Copy, save, or replace Input with Output using the icons in the Output header.</dd>
              </div>
              <div>
                <dt className="font-semibold text-[var(--text-strong)]">BAKE!</dt>
                <dd>Runs the whole recipe from top to bottom. The output shows a hex dump when the result is binary. Everything runs in your browser, so your data is not uploaded.</dd>
              </div>
              <div>
                <dt className="font-semibold text-[var(--text-strong)]">Auto Bake</dt>
                <dd>When checked, the recipe runs again every time you change the input, the recipe or an argument. Uncheck it to bake only when you press BAKE! or STEP.</dd>
              </div>
              <div>
                <dt className="font-semibold text-[var(--text-strong)]">STEP and breakpoints</dt>
                <dd>STEP runs one operation at a time so you can watch the data change. Auto Bake pauses after a step that has a breakpoint. Press STEP to continue one step, or BAKE! to run the whole recipe.</dd>
              </div>
            </dl>
          </HelpSection>

          <HelpSection title="Building your first recipe">
            <ol className="list-decimal space-y-1.5 pl-5">
              <li>Type or paste text in the Input panel, for example <code className="help-code">SGVsbG8sIFdvcmxkIQ==</code>.</li>
              <li>Use the search box in Operations (or press Ctrl/⌘ + K) and type <em>From Base64</em>.</li>
              <li>Double-click <em>From Base64</em>, or drag it into the Recipe panel. On touch devices, tap it.</li>
              <li>Output updates straight away when Auto Bake is on. Press BAKE! (Ctrl/⌘ + Enter) to run it again.</li>
              <li>Add more operations to chain them. The output of one step becomes the input of the next.</li>
              <li>Click a star to add an operation to Favourites. Use the disk icon in the Recipe header to save the recipe, or copy the page URL: the recipe is stored in the link hash after the # symbol.</li>
            </ol>
            <p className="mt-2 text-[var(--muted)]">Tip: <em>Fork</em> splits the input on a delimiter and runs the next operations on each part. End the branch with <em>Merge</em> to join the results. <em>Subsection</em> applies the following operations only to text that matches a regular expression.</p>
          </HelpSection>

          <HelpSection title="Favourites and saved recipes">
            <p>Favourites appear at the top of Operations on light-blue rows. Hover an operation and click the star to add or remove it. Favourites are stored in this browser.</p>
            <p className="mt-2">The Recipe header has four icons: collapse, save (disk), load (folder) and clear (trash). Saved recipes are kept in this browser only. To share a recipe, copy the URL: the recipe is encoded in the part after <code className="help-code">#recipe=</code>.</p>
          </HelpSection>

          <HelpSection title="Using the AI Chat">
            <p>Open AI Chat with the button in the top bar or Ctrl/⌘ + /. The panel is docked on the right; drag its left edge to resize it. On small screens it opens full-screen.</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>Replies stream as they are generated. Use <strong>Stop generating</strong> to cancel, <strong>Regenerate</strong> to try again, and <strong>Edit</strong> on your last message to change it.</li>
              <li>The buttons under the header send your current <strong>Input</strong>, <strong>Output</strong> or <strong>Recipe</strong> to the AI, or ask it to <strong>Explain this recipe</strong>. Secret-looking recipe arguments are hidden before sending.</li>
              <li>When the AI suggests a recipe, it includes a JSON block with an <strong>Apply recipe</strong> button. The button loads the operations into the Recipe panel and bakes them.</li>
              <li>The history button lists, searches, renames and deletes conversations. The download button exports the open chat as Markdown.</li>
              <li>Choose a mode in the header. The mode changes the assistant&apos;s instructions: General, Learn, Blue Team, Red Team, CTF Helper or Cert Prep.</li>
              <li>The AI can be wrong. Check important facts, CVE numbers, commands and results before you rely on them.</li>
            </ul>
          </HelpSection>

          <HelpSection title="Attaching files">
            <p>Use the paperclip, drag files onto the chat panel, or paste a screenshot into the message box. You can attach up to <strong>5 files per message</strong>.</p>
            <p className="mt-2"><strong>Supported types:</strong> .txt, .log, .md, .csv, .json, .xml, .yaml/.yml, .conf, .ini, .py, .js, .sh, .ps1, .html, .pdf, .docx and images (.png, .jpg, .webp). Other types are rejected. Images need a vision-capable model.</p>
            <p className="mt-2"><strong>Limits:</strong> by default 4 MB per file and 4 MB in total per request. Long text is cut off at 30,000 characters and marked <em>truncated</em>. Your server owner can change these limits with environment variables.</p>
            <p className="mt-2 rounded-md border-l-4 border-[var(--warning)] bg-[var(--warning-bg)] px-3 py-2 text-[var(--text)]">
              <strong>Privacy:</strong> Files are sent to the AI provider for processing. Redact secrets and credentials first. The workbench warns you when a file seems to contain API keys, private keys or passwords, but the warning is not perfect.
            </p>
            <p className="mt-2">Files are checked by extension and magic bytes, processed in memory and never executed or opened. Treat every upload as untrusted data, including malware samples and prompt-injection text.</p>
          </HelpSection>

          <HelpSection title="Modes explained">
            <dl className="space-y-2">
              {MODES.map((mode) => (
                <div key={mode.id}>
                  <dt className="font-semibold text-[var(--text-strong)]">{mode.label}</dt>
                  <dd>{mode.description}</dd>
                </div>
              ))}
            </dl>
          </HelpSection>

          <HelpSection title="Example prompts">
            <p className="mb-2">Click a prompt to put it in the AI message box. You can edit it before you send.</p>
            <div className="flex flex-col gap-1.5">
              {EXAMPLE_PROMPTS.map((example) => (
                <button key={example.label} type="button" onClick={() => onInsertPrompt(example.prompt)} className="help-prompt" title={example.prompt}>
                  <span>{example.label}</span>
                  <Plus size={14} className="shrink-0" aria-hidden="true" />
                </button>
              ))}
            </div>
          </HelpSection>

          <HelpSection title="Keyboard shortcuts">
            <table className="w-full border-collapse text-left text-[12px]">
              <tbody>
                {SHORTCUTS.map((shortcut) => (
                  <tr key={shortcut.keys} className="border-b border-[var(--border)] last:border-b-0">
                    <th scope="row" className="whitespace-nowrap py-1.5 pr-3 align-top font-mono text-[11.5px] font-semibold text-[var(--text-strong)]">{shortcut.keys}</th>
                    <td className="py-1.5 align-top">{shortcut.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </HelpSection>

          <HelpSection title="Responsible-use policy">
            <ul className="list-disc space-y-1 pl-5">
              <li>Use Cyber Chef for defensive security, education and <strong>authorised</strong> testing only. Test only systems you own or have written permission to test.</li>
              <li>Do not use the AI assistant to create malware, ransomware, phishing kits, credential stealers or exploits for real targets.</li>
              <li>For practice, use legal labs such as DVWA, HackTheBox, TryHackMe, PortSwigger Web Security Academy or your own virtual machines.</li>
              <li>Do not upload other people&apos;s personal data, live credentials or confidential files without permission.</li>
              <li>You are responsible for what you do with the results. The operations and AI output are provided without warranty.</li>
            </ul>
          </HelpSection>

          <HelpSection title="FAQ and troubleshooting">
            <dl className="space-y-2.5">
              <div>
                <dt className="font-semibold text-[var(--text-strong)]">AI Chat says it is not configured</dt>
                <dd>The server is missing its LLM settings. Add <code className="help-code">LLM_API_KEY</code> (and <code className="help-code">LLM_MODEL</code>, <code className="help-code">LLM_BASE_URL</code> if needed) to the server environment and restart. The key never goes in the browser.</dd>
              </div>
              <div>
                <dt className="font-semibold text-[var(--text-strong)]">I get a rate-limit or daily-limit message</dt>
                <dd>The server limits AI requests per network to stop abuse. Wait for the time shown in the message, or wait until after 00:00 UTC for the daily limit to reset.</dd>
              </div>
              <div>
                <dt className="font-semibold text-[var(--text-strong)]">A file was rejected</dt>
                <dd>Check the type and size. Renaming a file does not change its content: a text file given a .png name, or an executable given a .txt name, is rejected because extension and bytes do not match. Encrypted or scanned PDFs may have no extractable text.</dd>
              </div>
              <div>
                <dt className="font-semibold text-[var(--text-strong)]">Gzip or Gunzip fails</dt>
                <dd>Those operations need a current browser with the Compression Streams API. Update Chrome, Edge, Firefox or Safari. Gunzip expects real gzip data: run From Hex first if you pasted hex bytes.</dd>
              </div>
              <div>
                <dt className="font-semibold text-[var(--text-strong)]">The Apply recipe button does not appear</dt>
                <dd>The reply must contain a complete JSON code block with <code className="help-code">{`"type": "cyberchef-recipe"`}</code> and an <code className="help-code">operations</code> list. Wait until the reply stops streaming, or ask the AI to “suggest a Cyber Chef recipe as JSON”.</dd>
              </div>
              <div>
                <dt className="font-semibold text-[var(--text-strong)]">My recipe or chats disappeared</dt>
                <dd>Chats, favourites and saved recipes live in this browser&apos;s local storage. Clearing site data or using another browser or device hides them. Recipes in the URL are not affected.</dd>
              </div>
              <div>
                <dt className="font-semibold text-[var(--text-strong)]">The layout looks cramped</dt>
                <dd>Drag a splitter, close AI Chat, or choose a smaller font size in Options. On narrow screens the workbench switches to tabs at the bottom.</dd>
              </div>
            </dl>
          </HelpSection>

          <HelpSection title="About">
            <div className="mb-3 inline-flex rounded-lg border border-[var(--border)] bg-white p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="CyberChef logo" className="h-auto w-[230px] max-w-full object-contain" />
            </div>
            <p className="font-semibold text-[var(--text-strong)]">Cyber Chef {APP_VERSION}</p>
            <p className="mt-1">A browser-based cybersecurity workbench with an integrated AI assistant. Operations run locally in your browser. AI requests go through this app&apos;s server, which keeps the provider API key private.</p>
            <p className="mt-3 font-semibold text-[var(--text-strong)]">Credits</p>
            <p className="mt-1">
              Built with Next.js and React, styled with Tailwind CSS. Icons by Lucide. Markdown by react-markdown and remark-gfm. Code highlighting by highlight.js. Validation by Zod. PDF text extraction by unpdf. DOCX text extraction by mammoth. Zip packaging by fflate.
            </p>
            <p className="mt-3 text-[12px] text-[var(--muted)]">The Cyber Chef name and logo are provided by the app owner. This project is independent and is not affiliated with GCHQ&apos;s CyberChef. Open-source libraries keep their own licences; see the README for details.</p>
          </HelpSection>
        </div>

        <div className="flex shrink-0 items-center justify-between border-t border-[var(--border)] px-5 py-2.5 text-[11px] text-[var(--faint)]">
          <span>Cyber Chef v{APP_VERSION}</span>
          <span>Press Esc to close</span>
        </div>
      </aside>
    </div>
  );
}

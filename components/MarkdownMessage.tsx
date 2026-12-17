"use client";

import { isValidElement, memo, useMemo, useState, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import hljs from "highlight.js/lib/common";
import powershell from "highlight.js/lib/languages/powershell";
import { Check, Copy, Play } from "lucide-react";
import { copyToClipboard } from "@/lib/utils";

// Register PowerShell so CTF and blue-team snippets are highlighted. Common
// keeps the bundle small; unknown languages render as escaped plain text.
hljs.registerLanguage("powershell", powershell);
hljs.registerLanguage("ps1", powershell);

export type ApplyRecipeResult = { applied: number; skipped: string[]; error?: string };
export type ApplyRecipeHandler = (suggestion: unknown) => ApplyRecipeResult;

const LANGUAGE_ALIASES: Record<string, string> = {
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  ps1: "powershell",
  pwsh: "powershell",
  js: "javascript",
  jsx: "javascript",
  ts: "typescript",
  tsx: "typescript",
  py: "python",
  yml: "yaml",
  html: "xml",
  svg: "xml",
  htm: "xml",
  md: "markdown",
  text: "plaintext",
  txt: "plaintext",
  conf: "ini",
  dockerfile: "bash",
};

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function highlightCode(code: string, language: string): { html: string; label: string } {
  const normalized = LANGUAGE_ALIASES[language] ?? language;
  if (!normalized || normalized === "plaintext") return { html: escapeHtml(code), label: language || "text" };
  if (normalized === "json") {
    try {
      return { html: hljs.highlight(JSON.stringify(JSON.parse(code), null, 2), { language: "json", ignoreIllegals: true }).value, label: "json" };
    } catch {
      // Show the JSON exactly as written when it is not valid (for example mid-stream).
      return { html: hljs.highlight(code, { language: "json", ignoreIllegals: true }).value, label: "json" };
    }
  }
  try {
    if (!hljs.getLanguage(normalized)) return { html: escapeHtml(code), label: language };
    const result = hljs.highlight(code, { language: normalized, ignoreIllegals: true });
    return { html: result.value, label: normalized };
  } catch {
    return { html: escapeHtml(code), label: language };
  }
}

interface RecipeBlock {
  type: string;
  operations: unknown[];
}

function parseRecipeBlock(code: string, language: string): RecipeBlock | null {
  const lang = language.toLowerCase();
  if (lang && lang !== "json" && lang !== "jsonc") return null;
  try {
    const parsed = JSON.parse(code) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      if (record.type === "cyberchef-recipe" && Array.isArray(record.operations)) {
        return { type: "cyberchef-recipe", operations: record.operations };
      }
    }
  } catch {
    // Not complete or not valid JSON yet (common while a reply is still streaming).
  }
  return null;
}

interface CodeBlockProps {
  code: string;
  language: string;
  onApplyRecipe?: ApplyRecipeHandler;
}

function CodeBlock({ code, language, onApplyRecipe }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const [applied, setApplied] = useState<ApplyRecipeResult | null>(null);
  const { html, label } = useMemo(() => highlightCode(code, language.toLowerCase()), [code, language]);
  const recipe = useMemo(() => parseRecipeBlock(code, language), [code, language]);

  const handleCopy = async () => {
    const ok = await copyToClipboard(code);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }
  };

  const handleApply = () => {
    if (!onApplyRecipe || !recipe) return;
    setApplied(onApplyRecipe({ type: "cyberchef-recipe", operations: recipe.operations }));
  };

  return (
    <div className="md-codeblock">
      <div className="md-codeblock-head">
        <span className="font-mono text-[10.5px] uppercase tracking-wide text-[var(--muted)]">{recipe ? "recipe · json" : label}</span>
        <div className="flex items-center gap-1.5">
          {recipe && onApplyRecipe && (
            <button type="button" onClick={handleApply} className="md-apply-btn" title="Load this recipe into the Recipe panel and bake it">
              <Play size={11} fill="currentColor" aria-hidden="true" />
              {applied && applied.applied > 0 ? "Apply again" : "Apply recipe"}
            </button>
          )}
          <button type="button" onClick={handleCopy} className="md-copy-btn" aria-label="Copy code block" title="Copy code">
            {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>
        </div>
      </div>
      <pre className="md-pre">
        <code className={`hljs language-${label}`} dangerouslySetInnerHTML={{ __html: html }} />
      </pre>
      {recipe && applied && (
        <div className={`md-apply-note ${applied.applied > 0 ? "is-ok" : "is-error"}`} role="status">
          {applied.applied > 0
            ? `Loaded ${applied.applied} step${applied.applied === 1 ? "" : "s"} into the Recipe panel and baked it.${applied.skipped.length ? ` Skipped unknown operation${applied.skipped.length === 1 ? "" : "s"}: ${applied.skipped.join(", ")}.` : ""}`
            : applied.error ?? `No valid operations were found. Skipped: ${applied.skipped.join(", ") || "none"}.`}
        </div>
      )}
    </div>
  );
}

function nodeText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return nodeText(node.props.children);
  return "";
}

interface MarkdownMessageProps {
  content: string;
  onApplyRecipe?: ApplyRecipeHandler;
}

/**
 * XSS-safe Markdown renderer for assistant replies. Raw HTML is never rendered
 * (no rehype-raw). Code blocks are highlighted with highlight.js, which escapes
 * the code before adding span tags.
 */
function MarkdownMessage({ content, onApplyRecipe }: MarkdownMessageProps) {
  const components = useMemo<Components>(
    () => ({
      pre({ children }) {
        const child = Array.isArray(children) ? children[0] : children;
        if (isValidElement<{ className?: string; children?: ReactNode }>(child)) {
          const className = child.props.className ?? "";
          const language = /language-([\w+-]+)/.exec(className)?.[1]?.toLowerCase() ?? "";
          const code = nodeText(child.props.children).replace(/\n$/, "");
          return <CodeBlock code={code} language={language} onApplyRecipe={onApplyRecipe} />;
        }
        return <pre className="md-pre">{children}</pre>;
      },
      code({ children }) {
        return <code className="md-inline-code">{children}</code>;
      },
      a({ href, children }) {
        const safe = typeof href === "string" && /^(https?:|mailto:|#)/i.test(href) ? href : undefined;
        if (!safe) return <span>{children}</span>;
        return (
          <a href={safe} target="_blank" rel="noopener noreferrer nofollow" className="md-link">
            {children}
          </a>
        );
      },
      img({ alt }) {
        return <span className="md-img-placeholder">[image{alt ? `: ${alt}` : ""} not shown]</span>;
      },
      table({ children }) {
        return (
          <div className="md-table-wrap">
            <table>{children}</table>
          </div>
        );
      },
    }),
    [onApplyRecipe],
  );

  return (
    <div className="markdown">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
}

export default memo(MarkdownMessage);

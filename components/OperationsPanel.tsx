"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { OPERATIONS, getOperation, operationsByCategory } from "@/lib/ops";
import type { Operation } from "@/lib/ops/types";
import { cn } from "@/lib/utils";

interface OperationsPanelProps {
  favourites: string[];
  onToggleFavourite: (name: string) => void;
  onAddOperation: (name: string) => void;
}

function fuzzyScore(query: string, text: string): number {
  const q = query.toLowerCase().trim();
  const t = text.toLowerCase();
  if (!q) return 1;
  if (t === q) return 1000;
  if (t.startsWith(q)) return 820 - Math.max(0, t.length - q.length);
  const index = t.indexOf(q);
  if (index >= 0) return 640 - index * 2 - Math.max(0, t.length - q.length) * 0.2;
  // Subsequence match: rewards consecutive characters and early matches.
  let qi = 0;
  let score = 0;
  let streak = 0;
  let last = -2;
  for (let i = 0; i < t.length && qi < q.length; i++) {
    if (q[qi] === " " && t[i] !== " ") {
      // Spaces in the query are optional.
      qi++;
      continue;
    }
    if (t[i] === q[qi]) {
      streak = i === last + 1 ? streak + 1 : 0;
      score += 10 + streak * 5 - Math.min(5, i - last - 1);
      last = i;
      qi++;
      if (qi === q.length) return Math.max(1, 180 + score - (t.length - q.length) * 0.1);
    }
  }
  return -1;
}

function isTouchOnly(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(hover: none) and (pointer: coarse)").matches;
}

/** Left column: searchable, collapsible operation library with favourites. */
export default function OperationsPanel({ favourites, onToggleFavourite, onAddOperation }: OperationsPanelProps) {
  const [query, setQuery] = useState("");
  const [favouritesOpen, setFavouritesOpen] = useState(true);
  const [openCategories, setOpenCategories] = useState<Set<string>>(new Set());
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const favouriteNames = favourites.filter((name) => getOperation(name));
  const favouriteSet = useMemo(() => new Set(favouriteNames), [favouriteNames]);
  const trimmed = query.trim();

  const results = useMemo(() => {
    if (!trimmed) return [];
    return OPERATIONS.map((op) => {
      const score = Math.max(
        fuzzyScore(trimmed, op.name) * 1.6,
        fuzzyScore(trimmed, op.category) * 0.75,
        fuzzyScore(trimmed, op.description) * 0.45,
      );
      return { op, score };
    })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || a.op.name.localeCompare(b.op.name))
      .map((entry) => entry.op);
  }, [trimmed]);

  const toggleCategory = (category: string) => {
    setOpenCategories((previous) => {
      const next = new Set(previous);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return next;
    });
  };

  const renderRow = (op: Operation, favouriteRow: boolean) => {
    const isFavourite = favouriteSet.has(op.name);
    return (
      <div
        key={`${favouriteRow ? "fav" : "row"}-${op.name}`}
        role="button"
        tabIndex={0}
        draggable
        title={`${op.description}\nDouble-click or drag to add. On touch devices, tap to add.`}
        onDragStart={(event) => {
          event.dataTransfer.setData("application/x-cyberchef-op", op.name);
          event.dataTransfer.setData("text/plain", op.name);
          event.dataTransfer.effectAllowed = "copy";
        }}
        onDoubleClick={() => onAddOperation(op.name)}
        onClick={() => {
          if (isTouchOnly()) onAddOperation(op.name);
        }}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onAddOperation(op.name);
          }
        }}
        className={cn("op-row group", favouriteRow && "op-row-fav")}
        aria-label={`${op.name}. ${op.description} Press Enter to add to the recipe.`}
      >
        <span className="min-w-0 flex-1 truncate">{op.name}</span>
        <button
          type="button"
          draggable={false}
          onClick={(event) => {
            event.stopPropagation();
            onToggleFavourite(op.name);
          }}
          onDoubleClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
          aria-pressed={isFavourite}
          aria-label={isFavourite ? `Remove ${op.name} from favourites` : `Add ${op.name} to favourites`}
          title={isFavourite ? "Remove from Favourites" : "Add to Favourites"}
          className={cn(
            "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded transition-opacity focus-visible:outline-2 focus-visible:outline-[var(--accent)]",
            favouriteRow
              ? "opacity-0 hover:bg-white/40 hover:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
              : "opacity-0 hover:bg-[var(--hover)] group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100",
            "text-[var(--accent)]",
          )}
        >
          <span className="gi gi-star text-[15px]" aria-hidden="true" />
        </button>
      </div>
    );
  };

  return (
    <aside className="flex h-full min-h-0 min-w-0 flex-col bg-[var(--panel)]" aria-label="Operations">
      <div className="panel-header">
        <h2 className="panel-title">Operations</h2>
        <span
          className="text-[11px] font-normal leading-none text-[#999]"
          title={`${OPERATIONS.length} operations available`}
          aria-label={`${OPERATIONS.length} operations available`}
        >
          {OPERATIONS.length}
        </span>
      </div>

      <div className="relative shrink-0 border-b border-[var(--border)]">
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              if (query) setQuery("");
              else event.currentTarget.blur();
            }
          }}
          placeholder="Search..."
          aria-label="Search operations (Ctrl+K)"
          className="ops-search"
          autoComplete="off"
          spellCheck={false}
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              searchRef.current?.focus();
            }}
            className="absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text-strong)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            aria-label="Clear search"
            title="Clear search"
          >
            <X size={14} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="ops-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain" role="list" aria-label={trimmed ? "Search results" : "Operation categories"}>
        {trimmed ? (
          <>
            <div className="flex items-center justify-between px-2.5 py-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
              <span>Search results</span>
              <span className="tabular-nums">{results.length}</span>
            </div>
            {results.length === 0 ? (
              <p className="px-3.5 py-6 text-[12.5px] leading-relaxed text-[var(--muted)]">
                No operation matches <span className="font-semibold text-[var(--text-strong)]">“{trimmed}”</span>. Try a shorter word, such as “hex”, “hash” or “url”.
              </p>
            ) : (
              results.map((op) => renderRow(op, false))
            )}
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setFavouritesOpen((value) => !value)}
              aria-expanded={favouritesOpen}
              className="cat-header text-[var(--accent)]"
              title={favouritesOpen ? "Collapse Favourites" : "Expand Favourites"}
            >
              <span>Favourites</span>
              <span className="gi gi-star text-[20px] text-[#337ab7]" aria-hidden="true" />
            </button>
            {favouritesOpen && (
              <div>
                {favouriteNames.length === 0 ? (
                  <p className="px-3.5 py-3 text-[12px] leading-relaxed text-[var(--muted)]">No favourites yet. Hover over an operation and click the star to add it here.</p>
                ) : (
                  favouriteNames.map((name) => {
                    const op = getOperation(name);
                    return op ? renderRow(op, true) : null;
                  })
                )}
              </div>
            )}

            {operationsByCategory().map(({ category, operations }) => {
              const isOpen = openCategories.has(category);
              return (
                <div key={category}>
                  <button
                    type="button"
                    onClick={() => toggleCategory(category)}
                    aria-expanded={isOpen}
                    className="cat-header"
                    title={isOpen ? `Collapse ${category}` : `Expand ${category}`}
                  >
                    <span>{category}</span>
                  </button>
                  {isOpen && <div>{operations.map((op) => renderRow(op, false))}</div>}
                </div>
              );
            })}
          </>
        )}
      </div>
    </aside>
  );
}

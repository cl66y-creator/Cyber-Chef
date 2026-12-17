"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import { ArrowDown, ArrowUp, CircleDot, GripVertical, Power, Trash2, X } from "lucide-react";
import { getOperation } from "@/lib/ops";
import type { ArgValue, RecipeItem } from "@/lib/ops/types";
import { cn } from "@/lib/utils";

export interface SavedRecipe {
  id: string;
  name: string;
  recipe: Array<Record<string, unknown>>;
  createdAt: string;
}

interface RecipePanelProps {
  recipe: RecipeItem[];
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onAddOperation: (name: string, index?: number) => void;
  onUpdateArg: (id: string, argName: string, value: ArgValue) => void;
  onToggleDisabled: (id: string) => void;
  onToggleBreakpoint: (id: string) => void;
  onRemove: (id: string) => void;
  onReorder: (from: number, to: number) => void;
  onMove: (index: number, direction: -1 | 1) => void;
  onClear: () => void;
  savedRecipes: SavedRecipe[];
  onSave: (name: string) => void;
  onLoad: (id: string) => void;
  onDeleteSaved: (id: string) => void;
  autoBake: boolean;
  onAutoBakeChange: (enabled: boolean) => void;
  onBake: () => void;
  onStep: () => void;
  stepIndex: number | null;
}

const OP_MIME = "application/x-cyberchef-op";
const INDEX_MIME = "application/x-cyberchef-recipe-index";

/** Middle column: recipe cards, arguments, toggles, reordering and Bake/Step controls. */
export default function RecipePanel({
  recipe,
  collapsed,
  onToggleCollapsed,
  onAddOperation,
  onUpdateArg,
  onToggleDisabled,
  onToggleBreakpoint,
  onRemove,
  onReorder,
  onMove,
  onClear,
  savedRecipes,
  onSave,
  onLoad,
  onDeleteSaved,
  autoBake,
  onAutoBakeChange,
  onBake,
  onStep,
  stepIndex,
}: RecipePanelProps) {
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [loadOpen, setLoadOpen] = useState(false);
  const [saveName, setSaveName] = useState("");
  const saveInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (saveOpen) {
      const timer = window.setTimeout(() => {
        saveInputRef.current?.focus();
        saveInputRef.current?.select();
      }, 20);
      return () => window.clearTimeout(timer);
    }
  }, [saveOpen]);

  useEffect(() => {
    if (!saveOpen && !loadOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSaveOpen(false);
        setLoadOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [saveOpen, loadOpen]);

  const allowDrop = (event: DragEvent) => {
    const types = Array.from(event.dataTransfer.types);
    if (types.includes(OP_MIME) || types.includes(INDEX_MIME) || draggingIndex !== null) {
      event.preventDefault();
      event.dataTransfer.dropEffect = types.includes(OP_MIME) ? "copy" : "move";
      return true;
    }
    return false;
  };

  const handleDrop = (event: DragEvent, index: number) => {
    if (!allowDrop(event)) return;
    event.preventDefault();
    event.stopPropagation();
    const opName = event.dataTransfer.getData(OP_MIME);
    const fromRaw = event.dataTransfer.getData(INDEX_MIME);
    if (opName) {
      onAddOperation(opName, index);
    } else if (fromRaw !== "" || draggingIndex !== null) {
      const from = fromRaw !== "" ? Number(fromRaw) : draggingIndex;
      if (from !== null && Number.isInteger(from) && from >= 0 && from < recipe.length) {
        let to = index;
        if (from < index) to -= 1;
        to = Math.max(0, Math.min(recipe.length - 1, to));
        if (to !== from) onReorder(from, to);
      }
    }
    setDraggingIndex(null);
    setDropIndex(null);
  };

  const openSave = () => {
    setSaveName(`My recipe ${savedRecipes.length + 1}`);
    setSaveOpen(true);
  };

  const submitSave = () => {
    const name = saveName.trim() || `My recipe ${savedRecipes.length + 1}`;
    onSave(name);
    setSaveOpen(false);
  };

  const stepAtEnd = stepIndex !== null && stepIndex >= recipe.length;

  return (
    <section className="relative flex h-full min-h-0 min-w-0 flex-col bg-[var(--panel)]" aria-label="Recipe">
      <div className="panel-header">
        <h2 className="panel-title">Recipe</h2>
        <div className="flex items-center gap-0.5">
          <button type="button" className="icon-btn" onClick={onToggleCollapsed} aria-label={collapsed ? "Expand recipe" : "Collapse recipe"} aria-expanded={!collapsed} title={collapsed ? "Expand recipe" : "Collapse recipe"}>
            <span className={collapsed ? "gi gi-chevron-down" : "gi gi-chevron-up"} aria-hidden="true" />
          </button>
          <button type="button" className="icon-btn" onClick={openSave} aria-label="Save recipe" title="Save recipe in this browser">
            <span className="gi gi-floppy-disk" aria-hidden="true" />
          </button>
          <button type="button" className="icon-btn" onClick={() => setLoadOpen(true)} aria-label="Load saved recipe" title="Load a saved recipe" data-count={savedRecipes.length}>
            <span className="gi gi-folder-open" aria-hidden="true" />
          </button>
          <button type="button" className="icon-btn" onClick={onClear} aria-label="Clear recipe" title="Clear the recipe">
            <span className="gi gi-trash" aria-hidden="true" />
          </button>
        </div>
      </div>

      {!collapsed && (
        <div
          className={cn("recipe-scroll relative min-h-0 flex-1 overflow-y-auto", recipe.length === 0 && "is-empty")}
          onDragOver={(event) => {
            if (allowDrop(event)) setDropIndex(recipe.length);
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropIndex(null);
          }}
          onDrop={(event) => handleDrop(event, recipe.length)}
          aria-label="Recipe steps"
        >
          {recipe.length === 0 ? (
            <div className={cn("flex h-full items-center justify-center p-6 text-center text-[12.5px] leading-relaxed text-[var(--faint)] transition-colors", dropIndex !== null && "bg-[var(--accent-softer)] text-[var(--accent)]")}>
              {dropIndex !== null ? "Drop the operation to add it to the recipe." : ""}
            </div>
          ) : (
            <div className="space-y-2.5 p-2.5">
              {recipe.map((item, index) => {
                const op = getOperation(item.op);
                if (!op) {
                  return (
                    <div key={item.id} className="rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] p-3 text-[12.5px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--danger)]">Unknown operation: {item.op}</span>
                        <button type="button" className="icon-btn" onClick={() => onRemove(item.id)} aria-label={`Remove unknown operation ${item.op}`} title="Remove">
                          <X size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                }
                return (
                  <div
                    key={item.id}
                    data-recipe-index={index}
                    onDragOver={(event) => {
                      if (allowDrop(event)) setDropIndex(index);
                    }}
                    onDrop={(event) => handleDrop(event, index)}
                    className={cn(
                      "recipe-card group/card relative",
                      item.disabled && "is-disabled",
                      item.breakpoint && "is-breakpoint",
                      draggingIndex === index && "is-dragging",
                      dropIndex === index && draggingIndex !== index && "drop-before",
                      dropIndex === index && draggingIndex === index && "drop-self",
                    )}
                    aria-label={`Step ${index + 1}: ${item.op}`}
                  >
                    <div className="recipe-card-head">
                      <div
                        draggable
                        role="button"
                        tabIndex={-1}
                        aria-label={`Drag to reorder ${item.op}`}
                        title="Drag to reorder"
                        onDragStart={(event) => {
                          event.stopPropagation();
                          event.dataTransfer.setData(INDEX_MIME, String(index));
                          event.dataTransfer.setData("text/plain", `${index}`);
                          event.dataTransfer.effectAllowed = "move";
                          setDraggingIndex(index);
                          setDropIndex(index);
                        }}
                        onDragEnd={() => {
                          setDraggingIndex(null);
                          setDropIndex(null);
                        }}
                        className="drag-handle"
                      >
                        <GripVertical size={15} aria-hidden="true" />
                      </div>
                      <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-[var(--accent)]" title={op.description}>
                        <span className="mr-1 text-[10.5px] font-semibold tabular-nums text-[var(--faint)]">{index + 1}.</span>
                        {item.op}
                      </span>
                      {item.disabled && <span className="recipe-badge bg-[var(--panel-alt)] text-[var(--muted)]">disabled</span>}
                      {item.breakpoint && <span className="recipe-badge bg-[var(--warning-bg)] text-[var(--warning)]">breakpoint</span>}
                    </div>

                    <div className="space-y-2 px-2.5 py-2.5">
                      {op.args.length === 0 ? (
                        <p className="text-[11.5px] italic text-[var(--faint)]">No arguments</p>
                      ) : (
                        op.args.map((arg) => {
                          const value = item.args[arg.name] ?? arg.value;
                          const label = `${item.op}: ${arg.label}`;
                          if (arg.type === "boolean") {
                            return (
                              <label key={arg.name} className="flex cursor-pointer items-center gap-2 text-[12.5px] text-[var(--text)]" title={arg.hint}>
                                <input
                                  type="checkbox"
                                  checked={Boolean(value)}
                                  onChange={(event) => onUpdateArg(item.id, arg.name, event.target.checked)}
                                  className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                                  aria-label={label}
                                />
                                <span className="leading-snug">{arg.label}</span>
                              </label>
                            );
                          }
                          if (arg.type === "option") {
                            return (
                              <label key={arg.name} className="arg-row" title={arg.hint}>
                                <span className="arg-label">{arg.label}</span>
                                <select className="field-input arg-control" value={String(value)} onChange={(event) => onUpdateArg(item.id, arg.name, event.target.value)} aria-label={label}>
                                  {(arg.options ?? []).map((option) => (
                                    <option key={option} value={option}>
                                      {option}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            );
                          }
                          if (arg.type === "number") {
                            return (
                              <label key={arg.name} className="arg-row" title={arg.hint}>
                                <span className="arg-label">{arg.label}</span>
                                <input
                                  type="number"
                                  className="field-input arg-control tabular-nums"
                                  value={Number(value)}
                                  onChange={(event) => onUpdateArg(item.id, arg.name, event.target.value === "" ? 0 : Number(event.target.value))}
                                  aria-label={label}
                                  placeholder={arg.placeholder}
                                />
                              </label>
                            );
                          }
                          if (arg.type === "text") {
                            return (
                              <label key={arg.name} className="block" title={arg.hint}>
                                <span className="arg-label mb-1 block">{arg.label}</span>
                                <textarea
                                  className="field-input min-h-[52px] w-full resize-y font-mono text-[12px] leading-relaxed"
                                  rows={2}
                                  value={String(value)}
                                  placeholder={arg.placeholder}
                                  onChange={(event) => onUpdateArg(item.id, arg.name, event.target.value)}
                                  aria-label={label}
                                  spellCheck={false}
                                />
                              </label>
                            );
                          }
                          return (
                            <label key={arg.name} className="arg-row" title={arg.hint}>
                              <span className="arg-label">{arg.label}</span>
                              <input
                                type="text"
                                className="field-input arg-control"
                                value={String(value)}
                                placeholder={arg.placeholder}
                                onChange={(event) => onUpdateArg(item.id, arg.name, event.target.value)}
                                aria-label={label}
                                spellCheck={false}
                                autoComplete="off"
                              />
                            </label>
                          );
                        })
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-dashed border-[var(--border)] px-2 py-1 text-[11px] text-[var(--muted)]">
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => onMove(index, -1)}
                          disabled={index === 0}
                          className="icon-btn h-6! w-6!"
                          aria-label={`Move ${item.op} up`}
                          title="Move step up"
                        >
                          <ArrowUp size={13} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onMove(index, 1)}
                          disabled={index === recipe.length - 1}
                          className="icon-btn h-6! w-6!"
                          aria-label={`Move ${item.op} down`}
                          title="Move step down"
                        >
                          <ArrowDown size={13} aria-hidden="true" />
                        </button>
                        <span className="ml-1 tabular-nums text-[var(--faint)]">Step {index + 1}</span>
                      </div>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => onToggleDisabled(item.id)}
                          aria-pressed={item.disabled}
                          aria-label={item.disabled ? `Enable ${item.op}` : `Disable ${item.op}`}
                          title={item.disabled ? "Enable step" : "Disable toggle: skip this step when baking"}
                          className={cn("icon-btn h-6! w-6!", item.disabled && "bg-[var(--danger-soft)]! text-[var(--danger)]!")}
                        >
                          <Power size={13} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleBreakpoint(item.id)}
                          aria-pressed={item.breakpoint}
                          aria-label={item.breakpoint ? `Remove breakpoint from ${item.op}` : `Set breakpoint on ${item.op}`}
                          title={item.breakpoint ? "Breakpoint toggle: remove breakpoint" : "Breakpoint toggle: Auto Bake pauses after this step"}
                          className={cn("icon-btn h-6! w-6!", item.breakpoint && "bg-[var(--warning-bg)]! text-[var(--warning)]!")}
                        >
                          <CircleDot size={14} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemove(item.id)}
                          aria-label={`Remove ${item.op} from recipe`}
                          title="Remove step"
                          className="icon-btn h-6! w-6! hover:bg-[var(--danger-soft)]! hover:text-[var(--danger)]!"
                        >
                          <X size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
              <div className={cn("flex h-10 items-center justify-center rounded-md border border-dashed border-transparent text-[11.5px] text-[var(--faint)] transition-colors", dropIndex === recipe.length && draggingIndex !== null && "border-[var(--accent)] bg-[var(--accent-softer)] text-[var(--accent)]")}>
                {dropIndex === recipe.length && draggingIndex !== null ? "Drop here to move to the end" : ""}
              </div>
            </div>
          )}
        </div>
      )}

      {collapsed && <div className="min-h-0 flex-1" aria-hidden="true" />}

      <div className="recipe-bottombar">
        <button
          type="button"
          onClick={onStep}
          disabled={recipe.length === 0 || stepAtEnd}
          className="step-btn"
          title={recipe.length === 0 ? "Add operations to step through them" : stepAtEnd ? "End of recipe. Press BAKE to run everything again." : "Run one operation at a time"}
        >
          <span>STEP</span>
          {stepIndex !== null && recipe.length > 0 && <span className="text-[10px] font-medium tabular-nums text-[var(--faint)]">{Math.min(stepIndex, recipe.length)}/{recipe.length}</span>}
        </button>
        <button type="button" onClick={onBake} className="bake-btn" title="Bake the recipe now (Ctrl/⌘ + Enter)" aria-label="Bake recipe">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/chef.png" alt="" className="bake-hat" aria-hidden="true" />
          <span>BAKE!</span>
        </button>
        <label className="autobake-toggle" title="When on, the recipe re-runs whenever the input, recipe or arguments change">
          <input type="checkbox" checked={autoBake} onChange={(event) => onAutoBakeChange(event.target.checked)} aria-label="Auto Bake" />
          <span className="whitespace-nowrap">Auto Bake</span>
        </label>
      </div>

      {/* Save recipe dialog */}
      {saveOpen && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center p-4" role="presentation">
          <button type="button" className="absolute inset-0 cursor-default bg-black/35" aria-label="Cancel save" onClick={() => setSaveOpen(false)} tabIndex={-1} />
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="save-recipe-title"
            className="relative z-10 w-full max-w-[380px] rounded-xl border border-[var(--border)] bg-[var(--panel)] p-5 text-[var(--text)] shadow-[var(--shadow)]"
            onSubmit={(event) => {
              event.preventDefault();
              submitSave();
            }}
          >
            <h3 id="save-recipe-title" className="mb-3 text-[15px] font-bold text-[var(--text-strong)]">
              Save recipe
            </h3>
            <label className="mb-1.5 block text-[12.5px] font-semibold text-[var(--text)]" htmlFor="save-recipe-name">
              Recipe name
            </label>
            <input
              ref={saveInputRef}
              id="save-recipe-name"
              className="field-input mb-4 w-full"
              value={saveName}
              onChange={(event) => setSaveName(event.target.value)}
              maxLength={80}
              placeholder="For example: Decode Base64 log"
              autoComplete="off"
            />
            <p className="mb-4 text-[12px] text-[var(--muted)]">Saved recipes stay in this browser. You can also share the current URL: the recipe is kept in the link.</p>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setSaveOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                Save recipe
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Load recipe dialog */}
      {loadOpen && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center p-4" role="presentation">
          <button type="button" className="absolute inset-0 cursor-default bg-black/35" aria-label="Close load dialog" onClick={() => setLoadOpen(false)} tabIndex={-1} />
          <div role="dialog" aria-modal="true" aria-labelledby="load-recipe-title" className="relative z-10 flex max-h-[80dvh] w-full max-w-[440px] flex-col rounded-xl border border-[var(--border)] bg-[var(--panel)] text-[var(--text)] shadow-[var(--shadow)]">
            <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
              <h3 id="load-recipe-title" className="text-[15px] font-bold text-[var(--text-strong)]">
                Saved recipes
              </h3>
              <button type="button" className="icon-btn" onClick={() => setLoadOpen(false)} aria-label="Close load dialog" title="Close (Esc)">
                <X size={17} aria-hidden="true" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {savedRecipes.length === 0 ? (
                <p className="px-2 py-8 text-center text-[12.5px] leading-relaxed text-[var(--muted)]">No saved recipes yet. Build a recipe and click the save icon to keep it here.</p>
              ) : (
                <ul className="space-y-2">
                  {savedRecipes.map((saved) => (
                    <li key={saved.id} className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--panel-alt)] p-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-semibold text-[var(--text-strong)]">{saved.name}</div>
                        <div className="text-[11.5px] text-[var(--muted)]">
                          {saved.recipe.length} step{saved.recipe.length === 1 ? "" : "s"} · {new Date(saved.createdAt).toLocaleDateString()}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn-primary px-3! py-1! text-[12px]!"
                        onClick={() => {
                          onLoad(saved.id);
                          setLoadOpen(false);
                        }}
                      >
                        Load
                      </button>
                      <button type="button" className="icon-btn hover:text-[var(--danger)]!" onClick={() => onDeleteSaved(saved.id)} aria-label={`Delete saved recipe ${saved.name}`} title="Delete saved recipe">
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

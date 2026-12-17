"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LayoutGrid, ListTree, Wand2 } from "lucide-react";
import AIChatDrawer from "./AIChatDrawer";
import HelpSidebar from "./HelpSidebar";
import InputPanel, { type InputTab } from "./InputPanel";
import OperationsPanel from "./OperationsPanel";
import OptionsModal, { DEFAULT_OPTIONS, type WorkbenchOptions } from "./OptionsModal";
import OutputPanel from "./OutputPanel";
import RecipePanel, { type SavedRecipe } from "./RecipePanel";
import SplitPane from "./SplitPane";
import TopBar from "./TopBar";
import type { ApplyRecipeResult } from "./MarkdownMessage";
import { bakeRecipe, bytesToDisplay, inputToBytes, outputToInputText, randomId } from "@/lib/engine";
import { DEFAULT_FAVOURITES, buildRecipeFromSuggestion, coerceArgs, defaultsForArgs, getOperation, type ArgValue, type RecipeItem } from "@/lib/ops";
import { decodeRecipeHash, encodeRecipeHash, serializeRecipe } from "@/lib/recipe";
import { cn, copyToClipboard, downloadBlob } from "@/lib/utils";

const OPTIONS_KEY = "cyberchef:options:v1";
const FAVOURITES_KEY = "cyberchef:favourites:v1";
const SAVED_RECIPES_KEY = "cyberchef:savedRecipes:v1";
const MAX_INPUT_TABS = 10;
const MAX_INPUT_FILE_BYTES = 5 * 1024 * 1024;

interface OutputState {
  text: string;
  binary: boolean;
  note: string | null;
  bytes: Uint8Array;
}

const EMPTY_OUTPUT: OutputState = { text: "", binary: false, note: null, bytes: new Uint8Array(0) };

type ReadResult = { ok: true; name: string; value: string; binary: boolean } | { ok: false; error: string };

async function readInputFile(file: File): Promise<ReadResult> {
  if (file.size > MAX_INPUT_FILE_BYTES) return { ok: false, error: `"${file.name}" is too large for the Input panel (limit 5 MB). Use AI Chat to analyse larger files.` };
  try {
    const buffer = await file.arrayBuffer();
    const value = new TextDecoder("utf-8", { fatal: false }).decode(buffer).replace(/^\uFEFF/, "");
    const replacements = (value.match(/\uFFFD/g) ?? []).length;
    return { ok: true, name: file.name || "pasted-file.txt", value, binary: value.length > 0 && replacements / value.length > 0.02 };
  } catch {
    return { ok: false, error: `"${file.name}" could not be read.` };
  }
}

function loadStoredOptions(): WorkbenchOptions {
  try {
    const raw = window.localStorage.getItem(OPTIONS_KEY);
    if (!raw) return DEFAULT_OPTIONS;
    const parsed = JSON.parse(raw) as Partial<WorkbenchOptions>;
    return {
      theme: parsed.theme === "dark" ? "dark" : "light",
      fontSize: parsed.fontSize === "small" || parsed.fontSize === "large" ? parsed.fontSize : "medium",
      autoBakeDefault: parsed.autoBakeDefault !== false,
      lineEndings: parsed.lineEndings === "CRLF" ? "CRLF" : "LF",
      updateNotifications: false,
    };
  } catch {
    return DEFAULT_OPTIONS;
  }
}

/** Top-level client workbench: state, baking, layout, shortcuts and persistence. */
export default function Workbench() {
  const [hydrated, setHydrated] = useState(false);
  const [options, setOptions] = useState<WorkbenchOptions>(DEFAULT_OPTIONS);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [promptRequest, setPromptRequest] = useState<{ id: number; text: string } | null>(null);

  const [favourites, setFavourites] = useState<string[]>(DEFAULT_FAVOURITES);
  const [savedRecipes, setSavedRecipes] = useState<SavedRecipe[]>([]);
  const [recipe, setRecipe] = useState<RecipeItem[]>([]);
  const [recipeCollapsed, setRecipeCollapsed] = useState(false);

  const [tabs, setTabs] = useState<InputTab[]>([{ id: "input-1", name: "Input 1", value: "" }]);
  const [activeTabId, setActiveTabId] = useState("input-1");
  const tabCounter = useRef(1);
  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? tabs[0];
  const activeValue = activeTab?.value ?? "";

  const [output, setOutput] = useState<OutputState>(EMPTY_OUTPUT);
  const [bakeTimeMs, setBakeTimeMs] = useState(1);
  const [bakeError, setBakeError] = useState<{ message: string; op: string | null } | null>(null);
  const [autoBake, setAutoBake] = useState(true);
  const [stepIndex, setStepIndex] = useState<number | null>(null);
  const [pausedAtBreakpoint, setPausedAtBreakpoint] = useState(false);
  const [rightLayout, setRightLayout] = useState<"vertical" | "horizontal">("vertical");
  const [outputMaximized, setOutputMaximized] = useState(false);
  const [mobileTab, setMobileTab] = useState<"operations" | "recipe" | "io">("operations");

  const [toasts, setToasts] = useState<Array<{ id: string; message: string }>>([]);
  const toastTimers = useRef<number[]>([]);

  const pushToast = useCallback((message: string) => {
    const id = randomId("toast");
    setToasts((previous) => [...previous.slice(-2), { id, message }]);
    const timer = window.setTimeout(() => setToasts((previous) => previous.filter((toast) => toast.id !== id)), 2800);
    toastTimers.current.push(timer);
  }, []);

  useEffect(() => {
    return () => {
      for (const timer of toastTimers.current) window.clearTimeout(timer);
    };
  }, []);

  const resetStep = useCallback(() => {
    setStepIndex(null);
    setPausedAtBreakpoint(false);
  }, []);

  const skipAutoBakeRef = useRef(false);
  const bakeSeq = useRef(0);

  /* ------------------------------ Bake engine ----------------------------- */
  const execute = useCallback(async (recipeToUse: RecipeItem[], inputValue: string, opts: { limit?: number | null; ignoreBreakpoints?: boolean } = {}) => {
    const seq = ++bakeSeq.current;
    const limit = opts.limit ?? null;
    const trimmed = limit !== null ? recipeToUse.slice(0, limit) : recipeToUse;
    const started = performance.now();
    const result = await bakeRecipe(inputToBytes(inputValue), trimmed, { ignoreBreakpoints: opts.ignoreBreakpoints === true || limit !== null });
    if (seq !== bakeSeq.current) return;
    const display = bytesToDisplay(result.output);
    setOutput({ text: display.text, binary: display.binary, note: display.note, bytes: result.output });
    setBakeTimeMs(Math.max(1, Math.round(performance.now() - started)));
    setBakeError(result.error ? { message: result.error, op: result.errorOp } : null);
    if (limit === null && !opts.ignoreBreakpoints) {
      if (result.stoppedAtBreakpoint !== null) {
        setStepIndex(result.stoppedAtBreakpoint + 1);
        setPausedAtBreakpoint(true);
      } else {
        setStepIndex(null);
        setPausedAtBreakpoint(false);
      }
    }
  }, []);

  /* ------------------------------ Hydration ------------------------------- */
  useEffect(() => {
    const loadedOptions = loadStoredOptions();
    setOptions(loadedOptions);
    setAutoBake(loadedOptions.autoBakeDefault);
    try {
      const rawFavourites = window.localStorage.getItem(FAVOURITES_KEY);
      if (rawFavourites) {
        const parsed = JSON.parse(rawFavourites) as unknown;
        if (Array.isArray(parsed)) setFavourites(parsed.filter((name): name is string => typeof name === "string"));
      }
    } catch {
      // Keep defaults.
    }
    try {
      const rawSaved = window.localStorage.getItem(SAVED_RECIPES_KEY);
      if (rawSaved) {
        const parsed = JSON.parse(rawSaved) as unknown;
        if (Array.isArray(parsed)) {
          setSavedRecipes(
            parsed
              .filter((item): item is SavedRecipe => Boolean(item) && typeof item === "object" && typeof (item as SavedRecipe).id === "string" && Array.isArray((item as SavedRecipe).recipe))
              .slice(0, 60),
          );
        }
      }
    } catch {
      // Ignore corrupt saved recipes.
    }
    const fromHash = decodeRecipeHash(window.location.hash);
    if (fromHash) {
      if ("error" in fromHash) {
        pushToast(fromHash.error);
      } else {
        const built = buildRecipeFromSuggestion(fromHash.value, () => randomId("step"));
        if (built.items.length > 0) {
          setRecipe(built.items);
          pushToast(`Loaded ${built.items.length} step${built.items.length === 1 ? "" : "s"} from the shared URL`);
        } else if (built.error) {
          pushToast(built.error);
        }
      }
    }
    setHydrated(true);
  }, [pushToast]);

  /* ------------------------------ Persistence ----------------------------- */
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = options.theme;
    root.dataset.fontSize = options.fontSize;
  }, [options.theme, options.fontSize]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(OPTIONS_KEY, JSON.stringify(options));
    } catch {
      // Storage unavailable.
    }
  }, [options, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(FAVOURITES_KEY, JSON.stringify(favourites));
    } catch {
      // Storage unavailable.
    }
  }, [favourites, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(SAVED_RECIPES_KEY, JSON.stringify(savedRecipes));
    } catch {
      // Storage unavailable.
    }
  }, [savedRecipes, hydrated]);

  // Keep the recipe in the URL hash so links can be shared.
  useEffect(() => {
    if (!hydrated) return;
    const encoded = encodeRecipeHash(recipe);
    const url = new URL(window.location.href);
    if (encoded) {
      const nextHash = `#recipe=${encoded}`;
      if (url.hash !== nextHash) {
        url.hash = nextHash;
        window.history.replaceState(null, "", url.toString());
      }
    } else if (url.hash.startsWith("#recipe=")) {
      url.hash = "";
      window.history.replaceState(null, "", url.toString());
    }
  }, [recipe, hydrated]);

  // Load a recipe when the hash changes (for example the user pastes a shared link).
  useEffect(() => {
    const onHashChange = () => {
      const parsed = decodeRecipeHash(window.location.hash);
      if (!parsed) return;
      if ("error" in parsed) {
        pushToast(parsed.error);
        return;
      }
      const built = buildRecipeFromSuggestion(parsed.value, () => randomId("step"));
      if (built.items.length > 0) {
        if (stepIndex !== null) skipAutoBakeRef.current = false;
        setRecipe(built.items);
        resetStep();
        pushToast("Recipe loaded from the URL");
      }
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [pushToast, resetStep, stepIndex]);

  /* ------------------------------ Auto bake ------------------------------- */
  useEffect(() => {
    if (!hydrated || !autoBake || stepIndex !== null) return;
    if (skipAutoBakeRef.current) {
      skipAutoBakeRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      void execute(recipe, activeValue, { ignoreBreakpoints: false });
    }, 90);
    return () => window.clearTimeout(timer);
  }, [hydrated, autoBake, recipe, activeValue, stepIndex, execute]);

  /* ------------------------------ Input tabs ------------------------------ */
  const updateActiveValue = useCallback(
    (value: string) => {
      resetStep();
      setTabs((previous) => previous.map((tab) => (tab.id === activeTabId ? { ...tab, value } : tab)));
    },
    [activeTabId, resetStep],
  );

  const addInputTab = useCallback(() => {
    if (tabs.length >= MAX_INPUT_TABS) {
      pushToast(`You can keep up to ${MAX_INPUT_TABS} input tabs open.`);
      return;
    }
    tabCounter.current += 1;
    const id = randomId("tab");
    resetStep();
    setTabs((previous) => [...previous, { id, name: `Input ${tabCounter.current}`, value: "" }]);
    setActiveTabId(id);
  }, [pushToast, resetStep, tabs.length]);

  const closeInputTab = useCallback(
    (id: string) => {
      if (tabs.length <= 1) return;
      const index = tabs.findIndex((tab) => tab.id === id);
      const next = tabs.filter((tab) => tab.id !== id);
      setTabs(next);
      if (id === activeTabId) {
        setActiveTabId(next[Math.max(0, Math.min(next.length - 1, index - 1))].id);
        resetStep();
      }
    },
    [activeTabId, resetStep, tabs],
  );

  const selectInputTab = useCallback(
    (id: string) => {
      if (id === activeTabId) return;
      setActiveTabId(id);
      resetStep();
    },
    [activeTabId, resetStep],
  );

  const openFilesAsNewTabs = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      const slots = Math.max(0, MAX_INPUT_TABS - tabs.length);
      const accepted = files.slice(0, slots);
      if (files.length > slots) pushToast(`Only ${MAX_INPUT_TABS} input tabs can be open. Some files were skipped.`);
      if (accepted.length === 0) return;
      const results = await Promise.all(accepted.map(readInputFile));
      const newTabs: InputTab[] = [];
      let binaryWarning = false;
      results.forEach((result, index) => {
        if (!result.ok) {
          pushToast(result.error);
          return;
        }
        tabCounter.current += 1;
        newTabs.push({ id: randomId("tab"), name: result.name.slice(0, 60), value: result.value });
        if (result.binary) binaryWarning = true;
        void index;
      });
      if (newTabs.length === 0) return;
      resetStep();
      setTabs((previous) => [...previous, ...newTabs]);
      setActiveTabId(newTabs[0].id);
      pushToast(newTabs.length === 1 ? `Opened ${newTabs[0].name} as input` : `Opened ${newTabs.length} files as input tabs`);
      if (binaryWarning) pushToast("This file is not UTF-8 text. Binary bytes were replaced. Use AI Chat for binary files.");
    },
    [pushToast, resetStep, tabs.length],
  );

  const loadFileIntoCurrentTab = useCallback(
    async (file: File) => {
      const result = await readInputFile(file);
      if (!result.ok) {
        pushToast(result.error);
        return;
      }
      updateActiveValue(result.value);
      pushToast(`Loaded ${result.name} into the current input`);
      if (result.binary) pushToast("This file is not UTF-8 text. Binary bytes were replaced.");
    },
    [pushToast, updateActiveValue],
  );

  const changeLineEndings = useCallback(
    (lineEndings: "LF" | "CRLF") => {
      if (lineEndings === options.lineEndings) return;
      setOptions((previous) => ({ ...previous, lineEndings }));
      const converted = activeValue.replace(/\r\n|\r|\n/g, lineEndings === "CRLF" ? "\r\n" : "\n");
      if (converted !== activeValue) updateActiveValue(converted);
      pushToast(`Line endings set to ${lineEndings}`);
    },
    [activeValue, options.lineEndings, pushToast, updateActiveValue],
  );

  /* ------------------------------ Options modal --------------------------- */
  const handleOptionsChange = (next: WorkbenchOptions) => {
    const lineChanged = next.lineEndings !== options.lineEndings;
    const autoChanged = next.autoBakeDefault !== options.autoBakeDefault;
    setOptions(next);
    if (autoChanged) {
      setAutoBake(next.autoBakeDefault);
      resetStep();
    }
    if (lineChanged) {
      const converted = activeValue.replace(/\r\n|\r|\n/g, next.lineEndings === "CRLF" ? "\r\n" : "\n");
      if (converted !== activeValue) updateActiveValue(converted);
    }
  };

  const closeOptions = useCallback(() => setOptionsOpen(false), []);
  const closeHelp = useCallback(() => setHelpOpen(false), []);
  const closeAi = useCallback(() => setAiOpen(false), []);
  const toggleAi = useCallback(() => setAiOpen((value) => !value), []);

  /* ------------------------------ Bake / step ----------------------------- */
  const handleBake = useCallback(() => {
    if (!hydrated) return;
    if (stepIndex !== null) skipAutoBakeRef.current = true;
    setStepIndex(null);
    setPausedAtBreakpoint(false);
    void execute(recipe, activeValue, { ignoreBreakpoints: true });
  }, [activeValue, execute, hydrated, recipe, stepIndex]);

  const handleStep = useCallback(() => {
    if (!hydrated || recipe.length === 0) return;
    const next = stepIndex === null ? 1 : Math.min(recipe.length, stepIndex + 1);
    if (stepIndex !== null && next === stepIndex) return;
    setStepIndex(next);
    setPausedAtBreakpoint(false);
    void execute(recipe, activeValue, { limit: next, ignoreBreakpoints: true });
  }, [activeValue, execute, hydrated, recipe, stepIndex]);

  /* ------------------------------ Recipe actions -------------------------- */
  const beginRecipeEdit = useCallback(() => {
    skipAutoBakeRef.current = false;
    resetStep();
  }, [resetStep]);

  const addOperation = useCallback(
    (name: string, index?: number) => {
      const op = getOperation(name);
      if (!op) {
        pushToast(`Unknown operation: ${name}`);
        return;
      }
      const item: RecipeItem = { id: randomId("step"), op: op.name, args: defaultsForArgs(op), disabled: false, breakpoint: false };
      beginRecipeEdit();
      setRecipe((previous) => {
        const next = [...previous];
        const at = index === undefined ? next.length : Math.max(0, Math.min(next.length, index));
        next.splice(at, 0, item);
        return next;
      });
    },
    [beginRecipeEdit, pushToast],
  );

  const updateArg = useCallback(
    (id: string, argName: string, value: ArgValue) => {
      beginRecipeEdit();
      setRecipe((previous) =>
        previous.map((item) => {
          if (item.id !== id) return item;
          const op = getOperation(item.op);
          if (!op) return item;
          return { ...item, args: coerceArgs(op, { ...item.args, [argName]: value }) };
        }),
      );
    },
    [beginRecipeEdit],
  );

  const toggleDisabled = useCallback(
    (id: string) => {
      beginRecipeEdit();
      setRecipe((previous) => previous.map((item) => (item.id === id ? { ...item, disabled: !item.disabled } : item)));
    },
    [beginRecipeEdit],
  );

  const toggleBreakpoint = useCallback(
    (id: string) => {
      beginRecipeEdit();
      setRecipe((previous) => previous.map((item) => (item.id === id ? { ...item, breakpoint: !item.breakpoint } : item)));
    },
    [beginRecipeEdit],
  );

  const removeStep = useCallback(
    (id: string) => {
      beginRecipeEdit();
      setRecipe((previous) => previous.filter((item) => item.id !== id));
    },
    [beginRecipeEdit],
  );

  const reorderSteps = useCallback(
    (from: number, to: number) => {
      if (from === to) return;
      beginRecipeEdit();
      setRecipe((previous) => {
        if (from < 0 || from >= previous.length || to < 0 || to >= previous.length) return previous;
        const next = [...previous];
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved);
        return next;
      });
    },
    [beginRecipeEdit],
  );

  const moveStep = useCallback(
    (index: number, direction: -1 | 1) => {
      reorderSteps(index, index + direction);
    },
    [reorderSteps],
  );

  const clearRecipe = useCallback(() => {
    beginRecipeEdit();
    setRecipe([]);
    pushToast("Recipe cleared");
  }, [beginRecipeEdit, pushToast]);

  const toggleFavourite = useCallback(
    (name: string) => {
      const exists = favourites.includes(name);
      setFavourites(exists ? favourites.filter((item) => item !== name) : [...favourites, name]);
      pushToast(exists ? `Removed ${name} from Favourites` : `Added ${name} to Favourites`);
    },
    [favourites, pushToast],
  );

  const saveRecipe = useCallback(
    (name: string) => {
      if (recipe.length === 0) return;
      const saved: SavedRecipe = {
        id: randomId("saved"),
        name: name.slice(0, 80),
        recipe: JSON.parse(JSON.stringify(serializeRecipe(recipe))) as Array<Record<string, unknown>>,
        createdAt: new Date().toISOString(),
      };
      setSavedRecipes((previous) => [saved, ...previous].slice(0, 60));
      pushToast(`Recipe "${saved.name}" saved in this browser`);
    },
    [pushToast, recipe],
  );

  const loadSavedRecipe = useCallback(
    (id: string) => {
      const saved = savedRecipes.find((item) => item.id === id);
      if (!saved) return;
      const built = buildRecipeFromSuggestion(saved.recipe, () => randomId("step"));
      if (built.items.length === 0) {
        pushToast(built.error ?? "That saved recipe has no valid operations for this version.");
        return;
      }
      beginRecipeEdit();
      setRecipe(built.items);
      pushToast(`Loaded "${saved.name}" (${built.items.length} step${built.items.length === 1 ? "" : "s"})`);
    },
    [beginRecipeEdit, pushToast, savedRecipes],
  );

  const deleteSavedRecipe = useCallback(
    (id: string) => {
      setSavedRecipes((previous) => previous.filter((item) => item.id !== id));
      pushToast("Saved recipe deleted");
    },
    [pushToast],
  );

  /* ------------------------------ Output actions -------------------------- */
  const saveOutput = useCallback(() => {
    if (output.binary) {
      downloadBlob("cyber-chef-output.bin", output.bytes as unknown as BlobPart, "application/octet-stream");
    } else {
      downloadBlob("cyber-chef-output.txt", output.text, "text/plain;charset=utf-8");
    }
    pushToast("Output saved to a file");
  }, [output, pushToast]);

  const copyOutput = useCallback(async () => {
    const ok = await copyToClipboard(output.text);
    pushToast(ok ? "Output copied to clipboard" : "Could not copy automatically. Select the output text and copy it.");
  }, [output.text, pushToast]);

  const replaceInputWithOutput = useCallback(() => {
    updateActiveValue(output.binary ? outputToInputText(output.bytes) : output.text);
    pushToast("Input replaced with output");
  }, [output, pushToast, updateActiveValue]);

  /* ------------------------------ AI actions ------------------------------ */
  const applySuggestedRecipe = useCallback(
    (suggestion: unknown): ApplyRecipeResult => {
      // Accept a bare list of operations or an AI recipe object ({ type, operations }).
      const list =
        suggestion && typeof suggestion === "object" && !Array.isArray(suggestion) && Array.isArray((suggestion as { operations?: unknown }).operations)
          ? (suggestion as { operations: unknown[] }).operations
          : suggestion;
      const built = buildRecipeFromSuggestion(list, () => randomId("step"));
      if (built.error) {
        pushToast(built.error);
        return { applied: 0, skipped: built.skipped, error: built.error };
      }
      if (built.items.length === 0) {
        const message = built.skipped.length > 0 ? `No valid operations were found. Skipped: ${built.skipped.join(", ")}.` : "The suggested recipe has no operations.";
        pushToast(message);
        return { applied: 0, skipped: built.skipped, error: message };
      }
      skipAutoBakeRef.current = true;
      setRecipe(built.items);
      resetStep();
      setAutoBake(true);
      void execute(built.items, activeValue, { ignoreBreakpoints: true });
      pushToast(`Applied AI recipe: ${built.items.length} step${built.items.length === 1 ? "" : "s"} baked${built.skipped.length ? ` (skipped ${built.skipped.join(", ")})` : ""}`);
      return { applied: built.items.length, skipped: built.skipped };
    },
    [activeValue, execute, pushToast, resetStep],
  );

  const handleInsertPrompt = useCallback((text: string) => {
    setHelpOpen(false);
    setAiOpen(true);
    setPromptRequest((previous) => ({ id: (previous?.id ?? 0) + 1, text }));
  }, []);

  const workbenchContext = useMemo(() => ({ input: activeValue, output: output.text, recipe }), [activeValue, output.text, recipe]);

  /* ------------------------------ Keyboard shortcuts ---------------------- */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      if (!mod) return;
      if (event.key === "Enter") {
        if (optionsOpen || helpOpen) return;
        event.preventDefault();
        handleBake();
      } else if (event.key === "/") {
        event.preventDefault();
        setAiOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleBake, helpOpen, optionsOpen]);

  /* ------------------------------ Render ---------------------------------- */
  const inputPanel = (
    <InputPanel
      tabs={tabs}
      activeTabId={activeTab?.id ?? ""}
      value={activeValue}
      lineEndings={options.lineEndings}
      layout={rightLayout}
      onSelectTab={selectInputTab}
      onAddTab={addInputTab}
      onCloseTab={closeInputTab}
      onChange={updateActiveValue}
      onClear={() => updateActiveValue("")}
      onOpenFile={(file, asNewTab) => {
        if (asNewTab) void openFilesAsNewTabs([file]);
        else void loadFileIntoCurrentTab(file);
      }}
      onDropFiles={(files) => void openFilesAsNewTabs(files)}
      onLineEndingsChange={changeLineEndings}
      onToggleLayout={() => setRightLayout((value) => (value === "vertical" ? "horizontal" : "vertical"))}
    />
  );

  const outputPanel = (
    <OutputPanel
      text={output.text}
      binary={output.binary}
      note={output.note}
      bakeTimeMs={bakeTimeMs}
      error={bakeError}
      paused={pausedAtBreakpoint}
      lineEndings={options.lineEndings}
      maximized={outputMaximized}
      onSave={saveOutput}
      onCopy={() => void copyOutput()}
      onReplaceInput={replaceInputWithOutput}
      onToggleMaximize={() => setOutputMaximized((value) => !value)}
    />
  );

  const rightColumn = outputMaximized ? (
    outputPanel
  ) : rightLayout === "vertical" ? (
    <SplitPane key="io-vertical" direction="vertical" initialPercent={50} minPercent={18} maxPercent={82} ariaLabel="Resize Input and Output panels">
      {inputPanel}
      {outputPanel}
    </SplitPane>
  ) : (
    <SplitPane key="io-horizontal" direction="horizontal" initialPercent={50} minPercent={25} maxPercent={75} ariaLabel="Resize Input and Output panels">
      {inputPanel}
      {outputPanel}
    </SplitPane>
  );

  const recipePanel = (
    <RecipePanel
      recipe={recipe}
      collapsed={recipeCollapsed}
      onToggleCollapsed={() => setRecipeCollapsed((value) => !value)}
      onAddOperation={addOperation}
      onUpdateArg={updateArg}
      onToggleDisabled={toggleDisabled}
      onToggleBreakpoint={toggleBreakpoint}
      onRemove={removeStep}
      onReorder={reorderSteps}
      onMove={moveStep}
      onClear={clearRecipe}
      savedRecipes={savedRecipes}
      onSave={saveRecipe}
      onLoad={loadSavedRecipe}
      onDeleteSaved={deleteSavedRecipe}
      autoBake={autoBake}
      onAutoBakeChange={(enabled) => {
        skipAutoBakeRef.current = false;
        setAutoBake(enabled);
        resetStep();
      }}
      onBake={handleBake}
      onStep={handleStep}
      stepIndex={stepIndex}
    />
  );

  const operationsPanel = <OperationsPanel favourites={favourites} onToggleFavourite={toggleFavourite} onAddOperation={addOperation} />;

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[var(--panel)] text-[var(--text)]">
      <TopBar onOpenOptions={() => setOptionsOpen(true)} onOpenHelp={() => setHelpOpen(true)} onToggleAI={toggleAi} aiOpen={aiOpen} />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop workbench: three resizable columns */}
        <main className="hidden min-h-0 min-w-0 flex-1 md:flex" aria-label="Cyber Chef workbench">
          <SplitPane direction="horizontal" initialPercent={19.8} minPercent={13} maxPercent={32} ariaLabel="Resize Operations column">
            {operationsPanel}
            <SplitPane direction="horizontal" initialPercent={37.2} minPercent={22} maxPercent={48} ariaLabel="Resize Recipe and Input/Output columns">
              {recipePanel}
              {rightColumn}
            </SplitPane>
          </SplitPane>
        </main>

        {/* Mobile: tabs become full-width sections with bottom navigation */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col md:hidden">
          <div className="min-h-0 flex-1 overflow-hidden">
            {mobileTab === "operations" && operationsPanel}
            {mobileTab === "recipe" && recipePanel}
            {mobileTab === "io" && <div className="h-full min-h-0">{rightColumn}</div>}
          </div>
          <nav className="flex h-[56px] shrink-0 items-center justify-around border-t border-[var(--border)] bg-[var(--panel-alt)] px-2" aria-label="Workbench sections">
            {(
              [
                { id: "operations", label: "Operations", Icon: ListTree },
                { id: "recipe", label: "Recipe", Icon: Wand2 },
                { id: "io", label: "Input-Output", Icon: LayoutGrid },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setMobileTab(id)}
                aria-current={mobileTab === id ? "page" : undefined}
                className={cn(
                  "flex h-[42px] flex-1 flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)]",
                  mobileTab === id ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "text-[var(--muted)] hover:bg-[var(--hover)]",
                )}
              >
                <Icon size={16} aria-hidden="true" />
                {label}
              </button>
            ))}
          </nav>
        </div>

        <AIChatDrawer open={aiOpen} onClose={closeAi} workbench={workbenchContext} promptRequest={promptRequest} onApplyRecipe={applySuggestedRecipe} onToast={pushToast} />
      </div>

      <HelpSidebar open={helpOpen} onClose={closeHelp} onInsertPrompt={handleInsertPrompt} />
      <OptionsModal open={optionsOpen} options={options} onChange={handleOptionsChange} onClose={closeOptions} />

      {/* Toasts */}
      <div className="pointer-events-none fixed bottom-5 left-1/2 z-[95] flex w-auto max-w-[92vw] -translate-x-1/2 flex-col items-center gap-2" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className="toast" role="status">
            {toast.message}
          </div>
        ))}
      </div>
    </div>
  );
}

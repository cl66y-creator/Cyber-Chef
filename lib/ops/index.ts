import { coerceArgs, defaultsForArgs } from "./args";
import { cryptoOperations } from "./defs/crypto";
import { dataFormatOperations } from "./defs/data-format";
import { flowOperations } from "./defs/flow";
import { networkingOperations } from "./defs/networking";
import { textOperations } from "./defs/text";
import { CATEGORY_ORDER, type Category, type Operation, type RecipeItem, type RecipeSuggestion } from "./types";

/**
 * The complete operations registry.
 *
 * To add an operation: create an object with { name, category, description,
 * args, run } (see lib/ops/defs/*.ts), add it to the array in one of those
 * files, and export it here. No other file needs to change.
 */
export const OPERATIONS: Operation[] = [
  ...dataFormatOperations,
  ...cryptoOperations,
  ...networkingOperations,
  ...textOperations,
  ...flowOperations,
];

const byName = new Map<string, Operation>();
for (const op of OPERATIONS) {
  if (byName.has(op.name)) throw new Error(`Duplicate operation name in registry: ${op.name}`);
  byName.set(op.name, op);
}

export function getOperation(name: string): Operation | undefined {
  return byName.get(name);
}

export function getCategories(): Category[] {
  return [...CATEGORY_ORDER];
}

export function operationsByCategory(): Array<{ category: Category; operations: Operation[] }> {
  return CATEGORY_ORDER.map((category) => ({
    category,
    operations: OPERATIONS.filter((op) => op.category === category),
  })).filter((group) => group.operations.length > 0);
}

export { coerceArgs, defaultsForArgs };
export { DEFAULT_FAVOURITES } from "./types";
export type { ArgType, ArgValue, OperationArg } from "./types";

/**
 * Turn an untrusted list of { op, args } suggestions (from the AI or a shared
 * URL) into safe recipe items. Unknown operations are reported in `skipped`.
 */
export function buildRecipeFromSuggestion(
  suggestion: unknown,
  makeId: () => string,
): { items: RecipeItem[]; skipped: string[]; error?: string } {
  if (!Array.isArray(suggestion)) return { items: [], skipped: [], error: "Recipe must be a list of operations." };
  const items: RecipeItem[] = [];
  const skipped: string[] = [];
  for (const raw of suggestion.slice(0, 50)) {
    if (!raw || typeof raw !== "object") {
      skipped.push("(invalid item)");
      continue;
    }
    const entry = raw as Partial<RecipeSuggestion> & { disabled?: unknown; breakpoint?: unknown };
    const name = typeof entry.op === "string" ? entry.op : typeof (raw as { name?: unknown }).name === "string" ? (raw as { name: string }).name : "";
    const op = getOperation(name);
    if (!op) {
      skipped.push(name || "(missing name)");
      continue;
    }
    const rawArgs = entry.args && typeof entry.args === "object" && !Array.isArray(entry.args) ? (entry.args as Record<string, unknown>) : {};
    items.push({
      id: makeId(),
      op: op.name,
      args: coerceArgs(op, rawArgs),
      disabled: entry.disabled === true,
      breakpoint: entry.breakpoint === true,
    });
  }
  return { items, skipped };
}

export type { Category, Operation, RecipeItem, RecipeSuggestion };

import { decodeUtf8, encodeUtf8, fromBase64, toBase64 } from "./ops/encoding";
import type { ArgValue, RecipeItem, RecipeSuggestion } from "./ops/types";

export interface CompactRecipeItem extends RecipeSuggestion {
  disabled?: boolean;
  breakpoint?: boolean;
}

/** Compact, serialisable recipe (no UI ids). Used for URL hashes and saved recipes. */
export function serializeRecipe(recipe: RecipeItem[]): CompactRecipeItem[] {
  return recipe.map((item) => ({
    op: item.op,
    args: { ...item.args },
    ...(item.disabled ? { disabled: true } : {}),
    ...(item.breakpoint ? { breakpoint: true } : {}),
  }));
}

export function encodeRecipeHash(recipe: RecipeItem[]): string {
  if (recipe.length === 0) return "";
  const json = JSON.stringify(serializeRecipe(recipe));
  return toBase64(encodeUtf8(json)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Parse "#recipe=..." and return the raw suggestion list, or null if absent/invalid. */
export function decodeRecipeHash(hash: string): { value: unknown } | { error: string } | null {
  const match = /(?:^#|&)recipe=([^&]+)/.exec(hash);
  if (!match) return null;
  try {
    const raw = decodeURIComponent(match[1]);
    const json = decodeUtf8(fromBase64(raw));
    return { value: JSON.parse(json) as unknown };
  } catch {
    return { error: "The recipe in the URL could not be read. It may be incomplete or from an older version." };
  }
}

const SECRET_ARG = /(passphrase|password|secret|(^|_)key$|token)/i;

/** Recipe for the AI: secret-looking argument values are replaced with a placeholder. */
export function recipeForAI(recipe: RecipeItem[]): CompactRecipeItem[] {
  return recipe.map((item) => {
    const args: Record<string, ArgValue> = {};
    let masked = false;
    for (const [key, value] of Object.entries(item.args)) {
      if (SECRET_ARG.test(key) && typeof value === "string" && value.length > 0 && !/format/i.test(key)) {
        args[key] = "(hidden)";
        masked = true;
      } else {
        args[key] = value;
      }
    }
    return { op: item.op, args, ...(item.disabled ? { disabled: true } : {}), ...(item.breakpoint ? { breakpoint: true } : {}) };
  });
}

export function recipeHasMaskedArgs(recipe: RecipeItem[]): boolean {
  return recipe.some((item) => Object.keys(item.args).some((key) => SECRET_ARG.test(key) && typeof item.args[key] === "string" && String(item.args[key]).length > 0 && !/format/i.test(key)));
}

export function recipeSummary(recipe: RecipeItem[]): string {
  if (recipe.length === 0) return "(empty recipe)";
  return recipe.map((item, index) => `${index + 1}. ${item.op}${item.disabled ? " (disabled)" : ""}`).join("\n");
}

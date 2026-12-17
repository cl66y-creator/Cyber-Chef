export type ArgValue = string | number | boolean;
export type ArgType = "string" | "text" | "number" | "boolean" | "option";

export const CATEGORY_ORDER = [
  "Data format",
  "Encryption / Encoding",
  "Public Key",
  "Arithmetic / Logic",
  "Networking",
  "Language",
  "Utils",
  "Date / Time",
  "Extractors",
  "Compression",
  "Hashing",
  "Code tidy",
  "Forensics",
  "Multimedia",
  "Other",
  "Flow control",
] as const;

export type Category = (typeof CATEGORY_ORDER)[number];

export const DEFAULT_FAVOURITES = [
  "To Base64",
  "From Base64",
  "To Hex",
  "From Hex",
  "To Hexdump",
  "From Hexdump",
  "URL Decode",
  "Regular expression",
  "Entropy",
  "Fork",
  "Magic",
];

export interface OperationArg {
  name: string;
  label: string;
  type: ArgType;
  value: ArgValue;
  options?: string[];
  placeholder?: string;
  hint?: string;
}

export interface Operation {
  name: string;
  category: Category;
  description: string;
  args: OperationArg[];
  run(input: Uint8Array, args: Record<string, ArgValue>): Promise<Uint8Array> | Uint8Array;
}

export interface RecipeItem {
  id: string;
  op: string;
  args: Record<string, ArgValue>;
  disabled: boolean;
  breakpoint: boolean;
}

/** Recipe shape accepted from the AI or a URL hash (no UI ids or flags yet). */
export interface RecipeSuggestion {
  op: string;
  args?: Record<string, ArgValue>;
}

export interface BakeResult {
  output: Uint8Array;
  error: string | null;
  errorOp: string | null;
  durationMs: number;
  stepsRun: number;
  stoppedAtBreakpoint: number | null;
}

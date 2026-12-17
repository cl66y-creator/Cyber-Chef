import type { ArgValue, Operation, OperationArg } from "./types";

export function strArg(args: Record<string, ArgValue>, name: string, fallback = ""): string {
  const value = args[name];
  if (value === undefined || value === null) return fallback;
  return String(value);
}

export function numArg(args: Record<string, ArgValue>, name: string, fallback = 0): number {
  const value = args[name];
  if (value === undefined || value === null || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function boolArg(args: Record<string, ArgValue>, name: string, fallback = false): boolean {
  const value = args[name];
  if (value === undefined || value === null) return fallback;
  if (typeof value === "boolean") return value;
  if (typeof value === "string") return value === "true" || value === "on" || value === "1";
  return Boolean(value);
}

export function coerceArgValue(arg: OperationArg, value: unknown): ArgValue {
  if (arg.type === "boolean") {
    if (typeof value === "boolean") return value;
    if (typeof value === "string") return value === "true" || value === "on" || value === "1";
    return Boolean(value);
  }
  if (arg.type === "number") {
    const n = typeof value === "number" ? value : Number(value);
    return Number.isFinite(n) ? n : Number(arg.value);
  }
  if (arg.type === "option" && arg.options && arg.options.length > 0) {
    const s = String(value ?? arg.value);
    return arg.options.includes(s) ? s : String(arg.value);
  }
  return value === undefined || value === null ? String(arg.value) : String(value);
}

export function defaultsForArgs(op: Operation): Record<string, ArgValue> {
  const out: Record<string, ArgValue> = {};
  for (const arg of op.args) out[arg.name] = arg.value;
  return out;
}

/** Merge untrusted/partial args with the operation's defaults and coerce types. */
export function coerceArgs(op: Operation, partial?: Record<string, unknown> | null): Record<string, ArgValue> {
  const out = defaultsForArgs(op);
  if (!partial) return out;
  for (const arg of op.args) {
    if (Object.prototype.hasOwnProperty.call(partial, arg.name)) {
      out[arg.name] = coerceArgValue(arg, partial[arg.name]);
    }
  }
  return out;
}

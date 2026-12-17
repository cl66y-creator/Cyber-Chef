import { concatBytes, decodeEscapes, decodeUtf8Strict, encodeUtf8, splitBytes, toHex } from "./ops/encoding";
import { getOperation } from "./ops";
import { boolArg, strArg } from "./ops/args";
import type { BakeResult, RecipeItem } from "./ops/types";

interface Lane {
  /** Unchanged bytes before the matched/processed part. */
  pre: Uint8Array;
  /** Bytes that following operations transform. */
  data: Uint8Array;
  /** Unchanged bytes after the processed part. */
  post: Uint8Array;
}

const EMPTY = new Uint8Array(0);

/**
 * Run a recipe against input bytes. All operations are pure client-side
 * functions; only Fork, Merge and Subsection need engine support.
 */
export async function bakeRecipe(
  input: Uint8Array,
  recipe: RecipeItem[],
  options: { ignoreBreakpoints?: boolean } = {},
): Promise<BakeResult> {
  const started = typeof performance !== "undefined" ? performance.now() : Date.now();
  let data: Uint8Array = input;
  let stepsRun = 0;

  let limit = recipe.length;
  let stoppedAtBreakpoint: number | null = null;
  if (!options.ignoreBreakpoints) {
    for (let i = 0; i < recipe.length; i++) {
      const step = recipe[i];
      if (!step.disabled && step.breakpoint) {
        limit = i + 1;
        stoppedAtBreakpoint = i;
        break;
      }
    }
  }

  let lanes: Lane[] | null = null;
  let flowKind: "fork" | "subsection" | null = null;
  let originalSubsectionInput: Uint8Array | null = null;
  let currentOp: string | null = null;

  const elapsed = () => Math.max(0, (typeof performance !== "undefined" ? performance.now() : Date.now()) - started);

  const fail = (error: string, errorOp: string | null): BakeResult => ({
    output: data,
    error,
    errorOp,
    durationMs: elapsed(),
    stepsRun,
    stoppedAtBreakpoint: null,
  });

  try {
    for (let index = 0; index < limit; index++) {
      const step = recipe[index];
      if (step.disabled) continue;
      const op = getOperation(step.op);
      if (!op) return fail(`Unknown operation "${step.op}". It may have been removed from this build.`, step.op);
      const args = step.args;
      currentOp = op.name;

      if (op.name === "Fork") {
        if (flowKind !== null) throw new Error("Nested flow control is not supported. Merge the previous Fork or Subsection first.");
        const delimiter = encodeUtf8(decodeEscapes(strArg(args, "delimiter", "\\n")));
        const chunks = splitBytes(data, delimiter).filter((chunk) => !(boolArg(args, "ignoreEmpty", true) && chunk.length === 0));
        lanes = chunks.map((chunk) => ({ pre: EMPTY, data: chunk, post: EMPTY }));
        flowKind = "fork";
        stepsRun++;
        continue;
      }

      if (op.name === "Merge") {
        if (flowKind === null) {
          // Merge without Fork/Subsection is a pass-through.
          stepsRun++;
          continue;
        }
        if (flowKind === "subsection" && lanes && lanes.length === 0 && originalSubsectionInput) {
          data = originalSubsectionInput;
        } else if (lanes) {
          const delimiter = encodeUtf8(decodeEscapes(strArg(args, "delimiter", "\\n")));
          const parts = lanes.map((lane) => concatBytes(lane.pre, lane.data, lane.post));
          data = joinBytes(parts, delimiter);
        }
        lanes = null;
        flowKind = null;
        originalSubsectionInput = null;
        stepsRun++;
        continue;
      }

      if (op.name === "Subsection") {
        if (flowKind !== null) throw new Error("Nested flow control is not supported. Merge the previous Fork or Subsection first.");
        const pattern = strArg(args, "regex", "");
        const flags = strArg(args, "flags", "g");
        if (!pattern) throw new Error("Subsection needs a regular expression.");
        const regex = new RegExp(pattern, flags.includes("g") ? flags : `${flags}g`);
        const text = decodeUtf8Strict(data);
        if (text === null) throw new Error("Subsection needs UTF-8 text input.");
        const ranges: Array<[number, number]> = [];
        let match: RegExpExecArray | null;
        let guard = 0;
        while ((match = regex.exec(text)) !== null) {
          if (match[0].length === 0) {
            regex.lastIndex++;
            if (++guard > 1_000_000) break;
            continue;
          }
          const startByte = encodeUtf8(text.slice(0, match.index)).length;
          const endByte = startByte + encodeUtf8(match[0]).length;
          ranges.push([startByte, endByte]);
          if (++guard > 100_000) break;
        }
        if (ranges.length === 0) {
          lanes = [];
          originalSubsectionInput = data;
          flowKind = "subsection";
        } else {
          const built: Lane[] = [];
          let cursor = 0;
          for (const [start, end] of ranges) {
            built.push({ pre: data.slice(cursor, start), data: data.slice(start, end), post: EMPTY });
            cursor = end;
          }
          built[built.length - 1].post = data.slice(cursor);
          lanes = built;
          flowKind = "subsection";
        }
        stepsRun++;
        continue;
      }

      if (lanes !== null) {
        const nextLanes: Lane[] = [];
        for (const lane of lanes) {
          nextLanes.push({ ...lane, data: await op.run(lane.data, args) });
        }
        lanes = nextLanes;
      } else {
        data = await op.run(data, args);
      }
      stepsRun++;
    }

    // Unclosed Fork/Subsection: merge with the Fork delimiter or nothing for Subsection.
    if (flowKind !== null) {
      if (flowKind === "subsection" && lanes && lanes.length === 0 && originalSubsectionInput) {
        data = originalSubsectionInput;
      } else if (lanes) {
        // Unclosed flow control joins with no delimiter so Subsection can
        // rebuild the original text around the transformed matches.
        const parts = lanes.map((lane) => concatBytes(lane.pre, lane.data, lane.post));
        data = joinBytes(parts, EMPTY);
      }
    }

    return {
      output: data,
      error: null,
      errorOp: null,
      durationMs: elapsed(),
      stepsRun,
      stoppedAtBreakpoint,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return fail(message, currentOp);
  }
}

function joinBytes(parts: Uint8Array[], delimiter: Uint8Array): Uint8Array {
  if (parts.length === 0) return EMPTY;
  let total = delimiter.length * Math.max(0, parts.length - 1);
  for (const part of parts) total += part.length;
  const out = new Uint8Array(total);
  let offset = 0;
  parts.forEach((part, index) => {
    out.set(part, offset);
    offset += part.length;
    if (index < parts.length - 1) {
      out.set(delimiter, offset);
      offset += delimiter.length;
    }
  });
  return out;
}

export function hexDump(bytes: Uint8Array): string {
  if (bytes.length === 0) return "";
  const lines: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 16) {
    const slice = bytes.subarray(offset, offset + 16);
    let hex = "";
    for (let i = 0; i < 16; i++) {
      if (i < slice.length) hex += slice[i].toString(16).padStart(2, "0") + " ";
      else hex += "   ";
      if (i === 7) hex += " ";
    }
    let ascii = "";
    for (const byte of slice) ascii += byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : ".";
    lines.push(`${offset.toString(16).padStart(8, "0")}  ${hex} |${ascii}|`);
  }
  lines.push(`${(Math.ceil(bytes.length / 16) * 16).toString(16).padStart(8, "0")}`);
  return lines.join("\n");
}

export interface OutputDisplay {
  text: string;
  binary: boolean;
  note: string | null;
}

/** Convert output bytes to safe display text. Binary data becomes a hex dump. */
export function bytesToDisplay(bytes: Uint8Array): OutputDisplay {
  const decoded = decodeUtf8Strict(bytes);
  if (decoded !== null) {
    let suspicious = 0;
    for (let i = 0; i < decoded.length; i++) {
      const code = decoded.charCodeAt(i);
      if (code === 0 || (code < 32 && code !== 9 && code !== 10 && code !== 13)) suspicious++;
    }
    if (suspicious === 0 || suspicious / Math.max(1, decoded.length) < 0.02) {
      return { text: decoded, binary: false, note: null };
    }
  }
  return {
    text: hexDump(bytes),
    binary: true,
    note: `Binary output (${bytes.length.toLocaleString()} bytes) is shown as a hex dump.`,
  };
}

/** Browser-safe input encoding helper. */
export function inputToBytes(value: string): Uint8Array {
  return encodeUtf8(value);
}

export function outputToInputText(bytes: Uint8Array): string {
  const decoded = decodeUtf8Strict(bytes);
  if (decoded !== null) return decoded;
  return hexDump(bytes);
}

export function randomId(prefix = "id"): string {
  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.randomUUID === "function") return `${prefix}-${webCrypto.randomUUID()}`;
  const bytes = new Uint8Array(8);
  webCrypto.getRandomValues(bytes);
  return `${prefix}-${toHex(bytes)}`;
}

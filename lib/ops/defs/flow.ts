import type { Operation } from "../types";

/**
 * Flow control operations. Their real behaviour lives in lib/engine.ts because
 * they change how the following operations run. Calling them directly is a
 * pass-through, which makes the registry interface uniform.
 */
export const flowOperations: Operation[] = [
  {
    name: "Fork",
    category: "Flow control",
    description: "Split the input on a delimiter and run the following operations on every part separately. Use Merge to join the results with your own delimiter. Unclosed Fork joins with nothing.",
    args: [
      { name: "delimiter", label: "Delimiter (\\n, \\t, \\r\\n supported)", type: "string", value: "\\n" },
      { name: "ignoreEmpty", label: "Ignore empty parts", type: "boolean", value: true },
    ],
    run: (input) => input,
  },
  {
    name: "Merge",
    category: "Flow control",
    description: "Join the results of the parts created by the nearest Fork or Subsection using a delimiter.",
    args: [{ name: "delimiter", label: "Delimiter (\\n, \\t, \\r\\n supported)", type: "string", value: "\\n" }],
    run: (input) => input,
  },
  {
    name: "Subsection",
    category: "Flow control",
    description: "Apply the following operations only to the parts of the text that match a regular expression. Text outside the matches is kept unchanged. End the section with Merge (optional for an unclosed Subsection).",
    args: [
      { name: "regex", label: "Regular expression", type: "string", value: "", placeholder: "e.g. [A-Za-z0-9+/=]{16,}" },
      { name: "flags", label: "Flags", type: "string", value: "g", placeholder: "g" },
    ],
    run: (input) => input,
  },
];

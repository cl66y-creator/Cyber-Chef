// Small, dependency-free formatters and minifiers for the "Code tidy" category.
// They are token-aware enough to leave string literals untouched.

export function jsonBeautify(input: string, indentSize = 2): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch (error) {
    throw new Error(`Invalid JSON: ${error instanceof Error ? error.message : "parse error"}`);
  }
  return JSON.stringify(parsed, null, Math.max(0, Math.min(8, indentSize)));
}

export function jsonMinify(input: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch (error) {
    throw new Error(`Invalid JSON: ${error instanceof Error ? error.message : "parse error"}`);
  }
  return JSON.stringify(parsed);
}

/* ------------------------------- XML ------------------------------------- */

export function xmlMinify(xml: string): string {
  return xml
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/>\s+</g, "><")
    .trim();
}

export function xmlBeautify(xml: string, indentUnit = "  "): string {
  const trimmed = xml.trim();
  if (!trimmed) return "";
  const tokens = trimmed.match(/<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<!DOCTYPE[^>]*>|<\/?[^>]+>|[^<]+/g);
  if (!tokens) return trimmed;
  const lines: string[] = [];
  let depth = 0;
  const pad = () => indentUnit.repeat(Math.max(0, depth));
  for (const raw of tokens) {
    const token = raw.trim();
    if (!token) continue;
    if (token.startsWith("<?") || token.startsWith("<!")) {
      lines.push(pad() + token);
    } else if (token.startsWith("</")) {
      depth = Math.max(0, depth - 1);
      lines.push(pad() + token);
    } else if (token.startsWith("<")) {
      const selfClosing = /\/>$/.test(token);
      lines.push(pad() + token);
      if (!selfClosing) depth++;
    } else {
      lines.push(pad() + token);
    }
  }
  return lines.join("\n");
}

/* ------------------------------- CSS ------------------------------------- */

export function cssBeautify(css: string, indentUnit = "  "): string {
  let out = "";
  let depth = 0;
  let parens = 0;
  let i = 0;
  let pendingSpace = false;
  const newline = () => {
    out = out.replace(/[ \t]+$/, "");
    if (!out.endsWith("\n")) out += "\n";
    out += indentUnit.repeat(Math.max(0, depth));
    pendingSpace = false;
  };
  const write = (text: string) => {
    if (pendingSpace && out && !/[\s\n{(:;,]$/.test(out)) out += " ";
    pendingSpace = false;
    out += text;
  };
  while (i < css.length) {
    const ch = css[i];
    const next = css[i + 1];
    if (ch === "/" && next === "*") {
      const end = css.indexOf("*/", i + 2);
      const comment = end === -1 ? css.slice(i) : css.slice(i, end + 2);
      if (out && !out.endsWith("\n")) newline();
      write(comment);
      out += "\n" + indentUnit.repeat(Math.max(0, depth));
      i = end === -1 ? css.length : end + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < css.length) {
        if (css[j] === "\\") j += 2;
        else if (css[j] === ch) {
          j++;
          break;
        } else j++;
      }
      write(css.slice(i, j));
      i = j;
      continue;
    }
    if (/\s/.test(ch)) {
      pendingSpace = true;
      i++;
      continue;
    }
    if (ch === "(") {
      parens++;
      write("(");
      i++;
      continue;
    }
    if (ch === ")") {
      parens = Math.max(0, parens - 1);
      write(")");
      i++;
      continue;
    }
    if (ch === "{") {
      write(" {");
      depth++;
      newline();
      i++;
      continue;
    }
    if (ch === "}") {
      depth = Math.max(0, depth - 1);
      if (out && !out.endsWith("\n")) newline();
      else out = out.replace(/[ \t]+$/, "");
      write("}");
      if (css[i + 1] === ";") {
        out += ";";
        i++;
      }
      const rest = css.slice(i + 1).trimStart();
      if (rest && !rest.startsWith("}")) {
        out += "\n" + indentUnit.repeat(Math.max(0, depth));
      } else if (rest) {
        out += "\n" + indentUnit.repeat(Math.max(0, depth));
      }
      i++;
      continue;
    }
    if (ch === ";") {
      write(";");
      if (parens === 0) newline();
      i++;
      continue;
    }
    if (ch === ":") {
      write(": ");
      i++;
      continue;
    }
    if (ch === ",") {
      out = out.replace(/[ \t]+$/, "");
      out += ", ";
      i++;
      continue;
    }
    write(ch);
    i++;
  }
  return out
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function cssMinify(css: string): string {
  let out = "";
  let i = 0;
  while (i < css.length) {
    const ch = css[i];
    const next = css[i + 1];
    if (ch === "/" && next === "*") {
      const end = css.indexOf("*/", i + 2);
      i = end === -1 ? css.length : end + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < css.length) {
        if (css[j] === "\\") j += 2;
        else if (css[j] === ch) {
          j++;
          break;
        } else j++;
      }
      out += css.slice(i, j);
      i = j;
      continue;
    }
    if (/\s/.test(ch)) {
      let j = i;
      while (j < css.length && /\s/.test(css[j])) j++;
      const prev = out[out.length - 1] ?? "";
      const upcoming = css[j] ?? "";
      if (!/[{};:,>]/.test(prev) && !/[{};:,>]/.test(upcoming)) out += " ";
      i = j;
      continue;
    }
    if (ch === "{") {
      out = out.replace(/\s+$/, "") + "{";
      i++;
      continue;
    }
    if (ch === "}") {
      out = out.replace(/;\s*$/, "") + "}";
      i++;
      continue;
    }
    if (ch === ";") {
      out = out.replace(/\s+$/, "") + ";";
      i++;
      continue;
    }
    if (ch === ":") {
      out = out.replace(/\s+$/, "") + ":";
      i++;
      while (i < css.length && /\s/.test(css[i])) i++;
      continue;
    }
    if (ch === ",") {
      out = out.replace(/\s+$/, "") + ",";
      i++;
      while (i < css.length && /\s/.test(css[i])) i++;
      continue;
    }
    out += ch;
    i++;
  }
  return out.trim();
}

/* ----------------------------- JavaScript -------------------------------- */

interface JsToken {
  type: "word" | "string" | "template" | "regex" | "comment" | "punct";
  value: string;
}

const REGEX_PREFIX_KEYWORDS = new Set(["return", "case", "throw", "typeof", "void", "delete", "in", "of", "new", "else", "do", "yield", "await", "instanceof"]);
const MULTI_PUNCT = ["===", "!==", ">>>", "**=", "<<=", ">>=", "&&=", "||=", "??=", "...", "=>", "==", "!=", "<=", ">=", "&&", "||", "??", "?.", "++", "--", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<", ">>", "**"];

function regexAllowed(previous: JsToken | undefined): boolean {
  if (!previous) return true;
  if (previous.type === "word") return REGEX_PREFIX_KEYWORDS.has(previous.value);
  if (previous.type === "punct") return ![")", "]", "}", "++", "--"].includes(previous.value);
  return false;
}

function tokenizeJs(code: string): JsToken[] {
  const tokens: JsToken[] = [];
  let i = 0;
  while (i < code.length) {
    const ch = code[i];
    const next = code[i + 1];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === "/" && next === "/") {
      let j = i + 2;
      while (j < code.length && code[j] !== "\n" && code[j] !== "\r") j++;
      tokens.push({ type: "comment", value: code.slice(i, j) });
      i = j;
      continue;
    }
    if (ch === "/" && next === "*") {
      const end = code.indexOf("*/", i + 2);
      const j = end === -1 ? code.length : end + 2;
      tokens.push({ type: "comment", value: code.slice(i, j) });
      i = j;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      let j = i + 1;
      while (j < code.length) {
        if (code[j] === "\\") j += 2;
        else if (code[j] === ch) {
          j++;
          break;
        } else j++;
      }
      tokens.push({ type: ch === "`" ? "template" : "string", value: code.slice(i, j) });
      i = j;
      continue;
    }
    if (ch === "/" && regexAllowed(tokens[tokens.length - 1])) {
      let j = i + 1;
      let inClass = false;
      let valid = false;
      while (j < code.length && code[j] !== "\n" && code[j] !== "\r") {
        if (code[j] === "\\") {
          j += 2;
          continue;
        }
        if (code[j] === "[") inClass = true;
        else if (code[j] === "]") inClass = false;
        else if (code[j] === "/" && !inClass) {
          j++;
          valid = true;
          break;
        }
        j++;
      }
      if (valid) {
        while (j < code.length && /[a-z]/i.test(code[j])) j++;
        tokens.push({ type: "regex", value: code.slice(i, j) });
        i = j;
        continue;
      }
    }
    if (/[A-Za-z0-9_$]/.test(ch)) {
      let j = i + 1;
      while (j < code.length && /[A-Za-z0-9_$]/.test(code[j])) j++;
      tokens.push({ type: "word", value: code.slice(i, j) });
      i = j;
      continue;
    }
    let matched = "";
    for (const op of MULTI_PUNCT) {
      if (code.startsWith(op, i)) {
        matched = op;
        break;
      }
    }
    if (matched) {
      tokens.push({ type: "punct", value: matched });
      i += matched.length;
      continue;
    }
    tokens.push({ type: "punct", value: ch });
    i++;
  }
  return tokens;
}

const CONTROL_KEYWORDS = new Set(["if", "for", "while", "switch", "catch", "with"]);

export function jsBeautify(code: string, indentUnit = "  "): string {
  const tokens = tokenizeJs(code);
  let out = "";
  let depth = 0;
  let parenDepth = 0;
  let atLineStart = true;
  const pending: JsToken[] = [];

  const trimEnd = () => {
    out = out.replace(/[ \t]+$/, "");
  };
  const newline = () => {
    trimEnd();
    if (!out.endsWith("\n")) out += "\n";
    out += indentUnit.repeat(Math.max(0, depth));
    atLineStart = true;
  };
  const space = () => {
    if (atLineStart || out.endsWith(" ") || out.endsWith("\n") || out.endsWith("(") || out.endsWith("[")) return;
    out += " ";
  };
  const nextNonComment = (start: number): JsToken | undefined => {
    for (let i = start; i < tokens.length; i++) if (tokens[i].type !== "comment") return tokens[i];
    return undefined;
  };

  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    const value = token.value;
    const prev = pending.length ? pending[pending.length - 1] : undefined;
    const next = tokens[index + 1];

    if (token.type === "comment") {
      if (value.startsWith("//")) {
        if (!atLineStart) space();
        out += value;
        newline();
      } else {
        if (!atLineStart) newline();
        const lines = value.split(/\r?\n/);
        lines.forEach((line, i) => {
          if (i > 0) {
            out += "\n" + indentUnit.repeat(Math.max(0, depth));
          }
          out += line.trim();
        });
        newline();
      }
      pending.length = 0;
      atLineStart = true;
      continue;
    }

    if (value === "{") {
      if (prev && prev.value === ")") space();
      else if (prev && (prev.type === "word" || prev.type === "string" || prev.value === "]") && !["else", "try", "finally", "do"].includes(prev.value)) space();
      out += "{";
      depth++;
      pending.push(token);
      if (next && next.value === "}") {
        newline();
      } else {
        newline();
      }
      atLineStart = true;
      continue;
    }

    if (value === "}") {
      depth = Math.max(0, depth - 1);
      if (!atLineStart) newline();
      else out = out.replace(/[ \t]+$/, "");
      out += "}";
      pending.length = 0;
      pending.push(token);
      atLineStart = false;
      const after = nextNonComment(index + 1);
      const continues = after && [";", ",", ")", "]", ".", "?."].includes(after.value);
      const sameLineKeyword = after && after.type === "word" && ["else", "catch", "finally", "while"].includes(after.value);
      if (continues) {
        // Keep on the current line.
      } else if (sameLineKeyword) {
        out += " ";
        atLineStart = false;
      } else {
        newline();
      }
      continue;
    }

    if (value === ";") {
      out += ";";
      pending.length = 0;
      atLineStart = false;
      if (parenDepth === 0) newline();
      else out += " ";
      continue;
    }

    if (value === "(") {
      if (prev && prev.type === "word" && CONTROL_KEYWORDS.has(prev.value)) space();
      else if (prev && prev.type === "word" && prev.value === "function") space();
      else if (prev && ["if", "while", "for", "switch", "catch"].includes(prev.value)) space();
      out += "(";
      parenDepth++;
      pending.push(token);
      atLineStart = false;
      continue;
    }

    if (value === ")") {
      parenDepth = Math.max(0, parenDepth - 1);
      trimEnd();
      out += ")";
      pending.push(token);
      atLineStart = false;
      continue;
    }

    if (value === "[") {
      out += "[";
      pending.push(token);
      atLineStart = false;
      continue;
    }
    if (value === "]") {
      trimEnd();
      out += "]";
      pending.push(token);
      atLineStart = false;
      continue;
    }
    if (value === ",") {
      trimEnd();
      out += ", ";
      pending.push(token);
      atLineStart = false;
      continue;
    }
    if (value === "." || value === "?.") {
      trimEnd();
      out += value;
      pending.push(token);
      atLineStart = false;
      continue;
    }
    if (value === ":") {
      trimEnd();
      out += ": ";
      pending.push(token);
      atLineStart = false;
      continue;
    }

    if (token.type === "punct") {
      // Operators.
      const unary = (value === "!" || value === "~") || ((value === "+" || value === "-") && (!prev || prev.type === "punct" || (prev.type === "word" && REGEX_PREFIX_KEYWORDS.has(prev.value))));
      if (unary) {
        if (prev && (prev.type === "word" || prev.type === "string" || prev.value === ")")) space();
        out += value;
      } else {
        trimEnd();
        if (out && !out.endsWith("\n") && !out.endsWith("(") && !out.endsWith("[")) out += " ";
        out += value;
        out += " ";
        atLineStart = false;
      }
      pending.push(token);
      continue;
    }

    // Words, strings, templates, regexes.
    if (prev) {
      if (prev.type === "word" || prev.type === "string" || prev.type === "template" || prev.type === "regex" || [")", "]", "}"].includes(prev.value)) {
        if (!(prev.type === "word" && ["return", "typeof", "void", "delete", "throw", "new", "yield", "await", "case", "in", "of", "instanceof"].includes(prev.value) && value === ";")) {
          space();
        }
      } else if (prev.type === "punct" && [",", ":", "?", "=", "=>", "+", "-", "*", "/", "%", "&&", "||", "??", "==", "===", "!=", "!==", "<", ">", "<=", ">=", "&", "|", "^"].includes(prev.value)) {
        // Spacing already added by the operator/comma handlers.
      }
    }
    out += value;
    pending.push(token);
    atLineStart = false;
  }
  return out
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function jsMinify(code: string): string {
  const tokens = tokenizeJs(code).filter((token) => token.type !== "comment");
  let out = "";
  let previous: JsToken | undefined;
  for (const token of tokens) {
    const value = token.value;
    if (previous) {
      const prevLast = previous.value[previous.value.length - 1];
      const curFirst = value[0];
      let needSpace = false;
      const wordish = (t: JsToken) => t.type === "word" || t.type === "string" || t.type === "regex";
      if (wordish(previous) && wordish(token)) needSpace = true;
      else if (previous.type === "word" && token.type === "template") needSpace = true;
      else if (previous.type === "word" && ![";", ",", ")", "]", "}", ".", "?."].includes(value)) needSpace = true;
      else if (/[A-Za-z0-9_$]/.test(prevLast) && /[A-Za-z0-9_$'"`]/.test(curFirst)) needSpace = true;
      else if ((prevLast === "+" && curFirst === "+") || (prevLast === "-" && curFirst === "-")) needSpace = true;
      else if (prevLast === "/" && curFirst === "/") needSpace = true;
      else if (previous.value === ")" && (token.type === "regex" || token.type === "template" || token.type === "string")) needSpace = false;
      if (needSpace) out += " ";
    }
    out += value;
    previous = token;
  }
  return out.trim();
}

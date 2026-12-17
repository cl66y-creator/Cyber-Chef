// Build public/downloads/cyber-chef-source.zip from the project source.
// Run before `next build` (the "prebuild" script) or manually: node scripts/make-download.mjs
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync } from "fflate";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "public", "downloads");
const outFile = join(outDir, "cyber-chef-source.zip");

const INCLUDE_DIRS = ["app", "components", "lib", "public", "scripts", "tools", "test-fixtures"];
const INCLUDE_FILES = [".env.example", ".gitignore", "README.md", "TESTING.md", "LICENSE", "package.json", "bun.lock", "package-lock.json", "next.config.ts", "postcss.config.mjs", "tsconfig.json"];
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", "downloads"]);

const entries = {};

function addFile(absPath) {
  const rel = relative(root, absPath).split(sep).join("/");
  if (rel.startsWith("..")) return;
  entries[rel] = new Uint8Array(readFileSync(absPath));
}

function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const abs = join(dir, name);
    const stat = statSync(abs);
    if (stat.isDirectory()) walk(abs);
    else if (stat.isFile() && name !== "oversized-5mb.txt") addFile(abs);
  }
}

for (const dir of INCLUDE_DIRS) {
  const abs = join(root, dir);
  if (existsSync(abs) && statSync(abs).isDirectory()) walk(abs);
}
for (const file of INCLUDE_FILES) {
  const abs = join(root, file);
  if (existsSync(abs) && statSync(abs).isFile()) addFile(abs);
}

const zipped = zipSync(entries, { level: 6 });
mkdirSync(outDir, { recursive: true });
writeFileSync(outFile, zipped);
console.log(`[make-download] ${outFile} (${(zipped.length / 1024).toFixed(1)} KB, ${Object.keys(entries).length} files)`);

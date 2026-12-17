// Generates test-fixtures/oversized-5mb.txt (about 5 MB) for upload-limit tests.
// Usage: node scripts/make-oversized-fixture.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "test-fixtures");
mkdirSync(dir, { recursive: true });
const target = join(dir, "oversized-5mb.txt");
const line = "Cyber Chef oversized upload fixture. This line exists only to exceed the upload limit.\n";
const bytes = Buffer.alloc(5 * 1024 * 1024 + 65536, line);
writeFileSync(target, bytes);
console.log(`[make-oversized-fixture] wrote ${target} (${(bytes.length / (1024 * 1024)).toFixed(2)} MB)`);

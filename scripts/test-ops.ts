/* Quick engine/operation regression checks. Run with: bun scripts/test-ops.ts */
import { bakeRecipe, bytesToDisplay } from "../lib/engine";
import { OPERATIONS, buildRecipeFromSuggestion, coerceArgs, getOperation } from "../lib/ops";
import { decodeUtf8, encodeUtf8, toHex } from "../lib/ops/encoding";
import type { ArgValue, RecipeItem } from "../lib/ops/types";

let passed = 0;
let failed = 0;

function makeId() {
  return `t-${Math.random().toString(36).slice(2)}`;
}

function recipe(list: Array<[string, Record<string, ArgValue>?]>): RecipeItem[] {
  return list.map(([name, args]) => {
    const op = getOperation(name);
    if (!op) throw new Error(`Missing op: ${name}`);
    return { id: makeId(), op: name, args: coerceArgs(op, args ?? {}), disabled: false, breakpoint: false };
  });
}

async function run(input: string | Uint8Array, list: Array<[string, Record<string, ArgValue>?]>, wantHex = false): Promise<string> {
  const bytes = typeof input === "string" ? encodeUtf8(input) : input;
  const result = await bakeRecipe(bytes, recipe(list));
  if (result.error) throw new Error(result.error);
  return wantHex ? toHex(result.output) : decodeUtf8(result.output);
}

async function check(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    passed++;
  } catch (error) {
    failed++;
    console.error(`FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function eq(actual: unknown, expected: unknown, label = "") {
  if (actual !== expected) throw new Error(`${label} expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

function includes(actual: string, part: string) {
  if (!actual.includes(part)) throw new Error(`expected output to include ${JSON.stringify(part)}, got ${JSON.stringify(actual.slice(0, 300))}`);
}

async function main() {
  console.log(`Registry has ${OPERATIONS.length} operations in ${new Set(OPERATIONS.map((o) => o.category)).size} categories.`);
  const names = new Set(OPERATIONS.map((o) => o.name));
  for (const required of ["REGULAR", "To Base64", "From Base64", "URL Encode", "URL Decode", "AES Encrypt", "MD5", "Gunzip", "Gzip", "Fork", "Merge", "Subsection", "Magic", "JWT Decode", "Parse User Agent", "Defang URL", "Defang IP", "HMAC", "CRC32", "JSON Beautify", "XML Minify", "Parse X.509 Certificate", "Images"]) {
    if (required === "REGULAR" || required === "Images") continue;
    if (!names.has(required)) console.error(`MISSING required op: ${required}`);
  }
  if (OPERATIONS.length < 60) throw new Error("Need at least 60 operations");

  await check("Base64 roundtrip", async () => {
    eq(await run("hello world", [["To Base64"]]), "aGVsbG8gd29ybGQ=");
    eq(await run("aGVsbG8gd29ybGQ=", [["From Base64"]]), "hello world");
    eq(await run("hello?", [["To Base64", { urlSafe: true }]]), "aGVsbG8_");
    eq(await run("aGVsbG8_", [["From Base64"]]), "hello?");
  });
  await check("Base32 roundtrip", async () => {
    eq(await run("foobar", [["To Base32"]]), "MZXW6YTBOI======");
    eq(await run("MZXW6YTBOI======", [["From Base32"]]), "foobar");
  });
  await check("Hex/hexdump roundtrip", async () => {
    eq(await run("Hi", [["To Hex"]]), "4869");
    eq(await run("48 69", [["From Hex"]]), "Hi");
    const dump = await run("Hello, Cyber Chef!", [["To Hexdump"]]);
    eq(await run(dump, [["From Hexdump"]]), "Hello, Cyber Chef!");
  });
  await check("Binary/decimal/octal roundtrip", async () => {
    const input = new Uint8Array([0, 1, 65, 127, 128, 254, 255]);
    eq(await run(await run(input, [["To Binary"]]), [["From Binary"]], true), toHex(input));
    eq(await run(await run(input, [["To Decimal"]]), [["From Decimal"]], true), toHex(input));
    eq(await run(await run(input, [["To Octal"]]), [["From Octal"]], true), toHex(input));
  });
  await check("URL encode/decode", async () => {
    eq(await run("a b/c?d=é", [["URL Encode"]]), "a%20b%2Fc%3Fd%3D%C3%A9");
    eq(await run("a%20b%2Fc%3Fd%3D%C3%A9", [["URL Decode"]]), "a b/c?d=é");
    eq(await run("hello+world%21", [["URL Decode"]]), "hello world!");
    eq(await run("https://example.com/a b", [["URL Encode", { mode: "Full URI" }]]), "https://example.com/a%20b");
  });
  await check("HTML entities", async () => {
    eq(await run("<b>\"x\" & 'y'</b>", [["To HTML Entity"]]), "&lt;b&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/b&gt;");
    eq(await run("&lt;b&gt;&#65;&#x42;&amp;&quot;", [["From HTML Entity"]]), "<b>AB&\"");
  });
  await check("Charcode", async () => {
    eq(await run("AB", [["To Charcode"]]), "65 66");
    eq(await run("65 66", [["From Charcode"]]), "AB");
    eq(await run("0x41 0x42", [["From Charcode", { base: "Auto" }]]), "AB");
  });
  await check("ROT13/ROT47", async () => {
    eq(await run("Hello, World!", [["ROT13"]]), "Uryyb, Jbeyq!");
    eq(await run("Hello", [["ROT47"]]), "w6==@");
  });
  await check("XOR", async () => {
    const out = await run("secret", [["XOR", { key: "key" }], ["To Hex"]]);
    eq(out, toHex(new Uint8Array([0x73 ^ 0x6b, 0x65 ^ 0x65, 0x63 ^ 0x79, 0x72 ^ 0x6b, 0x65 ^ 0x65, 0x74 ^ 0x79])));
  });
  await check("Vigenere", async () => {
    const enc = await run("ATTACKATDAWN", [["Vigenère Encode", { key: "LEMON" }]]);
    eq(enc, "LXFOPVEFRNHR");
    eq(await run(enc, [["Vigenère Decode", { key: "LEMON" }]]), "ATTACKATDAWN");
  });
  await check("AES encrypt/decrypt", async () => {
    const enc = await run("top secret message", [["AES Encrypt", { passphrase: "correct horse battery staple" }]]);
    if (!enc.startsWith("CC1.")) throw new Error("bad format");
    eq(await run(enc, [["AES Decrypt", { passphrase: "correct horse battery staple" }]]), "top secret message");
    const bad = await bakeRecipe(encodeUtf8(enc), recipe([["AES Decrypt", { passphrase: "wrong" }]]));
    if (!bad.error) throw new Error("wrong passphrase should fail");
  });
  await check("MD5 vectors", async () => {
    eq(await run("", [["MD5"]]), "d41d8cd98f00b204e9800998ecf8427e");
    eq(await run("abc", [["MD5"]]), "900150983cd24fb0d6963f7d28e17f72");
    eq(await run("The quick brown fox jumps over the lazy dog", [["MD5"]]), "9e107d9d372bb6826bd81d3542a419d6");
  });
  await check("SHA vectors", async () => {
    eq(await run("abc", [["SHA-1"]]), "a9993e364706816aba3e25717850c26c9cd0d89d");
    eq(await run("abc", [["SHA-256"]]), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    eq((await run("abc", [["SHA-512"]])).slice(0, 32), "ddaf35a193617abacc417349ae204131");
  });
  await check("HMAC vector", async () => {
    eq(await run("The quick brown fox jumps over the lazy dog", [["HMAC", { key: "key" }]]), "f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8");
  });
  await check("CRC32 vector", async () => {
    eq(await run("123456789", [["CRC32"]]), "cbf43926");
    eq(await run("123456789", [["CRC32", { output: "Decimal" }]]), "3421780262");
  });
  await check("Gzip roundtrip", async () => {
    const gz = await run("hello gzip ".repeat(50), [["Gzip"]], true);
    if (!gz.startsWith("1f8b")) throw new Error("gzip magic missing");
    // Feed raw gzip bytes through Gunzip via engine.
    const result = await bakeRecipe(await bakeRecipe(encodeUtf8("hello gzip ".repeat(50)), recipe([["Gzip"]])).then((r) => r.output), recipe([["Gunzip"]]));
    eq(decodeUtf8(result.output), "hello gzip ".repeat(50));
  });
  await check("Regular expression", async () => {
    eq(await run("a1 b2 c3", [["Regular expression", { regex: "([a-z])(\\d)", flags: "g", replacement: "$2$1" }]]), "1a 2b 3c");
    eq(await run("x=1 y=2", [["Regular expression", { regex: "\\d+", flags: "", replacement: "$&" }]]), "1");
  });
  await check("Find/Replace", async () => {
    eq(await run("foo bar foo", [["Find / Replace", { find: "foo", replace: "baz" }]]), "baz bar baz");
    eq(await run("foo bar foo", [["Find / Replace", { find: "foo", replace: "baz", mode: "First" }]]), "baz bar foo");
    eq(await run("aBc abc", [["Find / Replace", { find: "ABC", replace: "x", caseInsensitive: true }]]), "x x");
  });
  await check("Entropy", async () => {
    includes(await run("aaaa", [["Entropy"]]), "Shannon entropy: 0.000000");
    includes(await run("abcd", [["Entropy"]]), "2.000000");
  });
  await check("Sort/Unique/Split/Join", async () => {
    eq(await run("b\na\nc\na", [["Sort"], ["Unique"]]), "a\nb\nc");
    eq(await run("a,b,c", [["Split"], ["Join", { delimiter: " | " }]]), "a | b | c");
    eq(await run("  a  b\n c ", [["Remove Whitespace"]]), "abc");
  });
  await check("Extractors", async () => {
    const log = "User bob@example.com from 192.168.1.10 visited https://evil.example.com/a?b=1, and 10.0.0.300 invalid. Backup DNS 2001:db8::1 at 12:34:56. Hash d41d8cd98f00b204e9800998ecf8427e CVE-2021-44228";
    includes(await run(log, [["Extract IP addresses"]]), "192.168.1.10");
    includes(await run(log, [["Extract IP addresses"]]), "2001:db8::1");
    eq((await run(log, [["Extract IP addresses"]])).includes("10.0.0.300"), false);
    eq((await run(log, [["Extract IP addresses"]])).includes("12:34:56"), false);
    eq(await run(log, [["Extract Email addresses"]]), "bob@example.com");
    includes(await run(log, [["Extract URLs"]]), "https://evil.example.com/a?b=1");
    includes(await run(log, [["Extract Domains"]]), "evil.example.com");
    includes(await run(log, [["Extract Hashes"]]), "[MD5]");
    includes(await run(log, [["Extract IOCs"]]), "CVE-2021-44228");
  });
  await check("Strings", async () => {
    eq(await run(new Uint8Array([0, 72, 101, 108, 108, 111, 0, 1, 87, 111, 114, 108, 100, 0]), [["Strings"]]), "Hello\nWorld");
  });
  await check("Date/time", async () => {
    includes(await run("0", [["From UNIX Timestamp"]]), "1970-01-01T00:00:00.000Z");
    eq(await run("2024-01-01T00:00:00Z", [["To UNIX Timestamp"]]), "1704067200");
    includes(await run("1700000000", [["Parse DateTime"]]), "2023-11-14T22:13:20.000Z");
  });
  await check("JSON/XML/CSS/JS", async () => {
    eq(await run('{"a":1,"b":[2,3]}', [["JSON Beautify"]]), '{\n  "a": 1,\n  "b": [\n    2,\n    3\n  ]\n}');
    eq(await run('{ "a" : 1 }', [["JSON Minify"]]), '{"a":1}');
    includes(await run("<a><b>x</b></a>", [["XML Beautify"]]), "  <b>");
    eq(await run("<a>\n  <b>x</b>\n</a>", [["XML Minify"]]), "<a><b>x</b></a>");
    includes(await run("a{color:red;margin:0}", [["CSS Beautify"]]), "  color: red;");
    eq(await run("a { color: red; margin: 0px; }", [["CSS Minify"]]), "a{color:red;margin:0px}");
    const js = "function f(a){if(a){return 'x;}'}else{return `y${a}`}} // hi";
    const pretty = await run(js, [["JavaScript Beautify"]]);
    includes(pretty, "function f(a) {");
    const min = await run(pretty, [["JavaScript Minify"]]);
    includes(min, "'x;}'");
    if (min.includes("// hi")) throw new Error("comment not removed");
  });
  await check("JWT Decode", async () => {
    const jwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";
    const out = await run(jwt, [["JWT Decode", { secret: "" }]]);
    includes(out, '"alg": "HS256"');
    includes(out, '"name": "John Doe"');
    const verified = await run(jwt, [["JWT Decode", { secret: "your-256-bit-secret" }]]);
    includes(verified.toLowerCase(), "valid");
  });
  await check("User agent", async () => {
    const out = await run("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36", [["Parse User Agent"]]);
    includes(out, '"browser": "Chrome"');
    includes(out, '"os": "Windows 10/11"');
  });
  await check("Defang/Fang", async () => {
    eq(await run("Visit https://evil.example.com/a?x=1 or 8.8.8.8", [["Defang URL"], ["Defang IP"]]), "Visit hxxps[://]evil[.]example[.]com/a?x=1 or 8[.]8[.]8[.]8");
    eq(await run("hxxps[://]evil[.]example[.]com and 8[.]8[.]8[.]8", [["Fang URL / IP"]]), "https://evil.example.com and 8.8.8.8");
  });
  await check("CIDR", async () => {
    const out = await run("192.168.1.10/24", [["Parse IPv4 CIDR"]]);
    includes(out, "Network address:  192.168.1.0/24");
    includes(out, "Broadcast:        192.168.1.255");
    includes(out, "Usable hosts:     254");
    const out31 = await run("10.0.0.0/31", [["Parse IPv4 CIDR"]]);
    includes(out31, "Usable hosts:     2");
  });
  await check("Parse URI", async () => {
    const out = await run("https://user:pass@example.com:8443/a/b?x=1&y=2#top", [["Parse URI"]]);
    includes(out, "Port:      8443");
    includes(out, "x = 1");
    includes(out, "Password:  (present, hidden)");
  });
  await check("Magic + Bitwise", async () => {
    includes(await run("aGVsbG8gd29ybGQ=", [["Magic"]]), "From Base64");
    includes(await run("48656c6c6f", [["Magic"]]), "From Hex");
    eq(await run("A", [["Bitwise NOT"]]), "be");
    eq(await run("A", [["Bitwise XOR", { key: "20", keyFormat: "Hex", output: "Raw bytes" }], ["To Hex"]]), "61");
  });
  await check("Flow control Fork/Merge", async () => {
    eq(await run("a\nb\nc", [["Fork"], ["To Upper Case"], ["Merge", { delimiter: "," }]]), "A,B,C");
    eq(await run("a\nb", [["Fork"], ["To Upper Case"]]), "AB");
  });
  await check("Flow control Subsection", async () => {
    eq(await run("id=12345 name=abc", [["Subsection", { regex: "\\d+", flags: "g" }], ["To Hex"], ["Merge", { delimiter: "" }]]), "id=3132333435 name=abc");
    eq(await run("no digits", [["Subsection", { regex: "\\d+", flags: "g" }], ["To Hex"], ["Merge", { delimiter: "" }]]), "no digits");
  });
  await check("Disabled operations and breakpoints", async () => {
    const r = recipe([["To Upper Case"], ["To Base64"]]);
    r[0].disabled = true;
    const result = await bakeRecipe(encodeUtf8("abc"), r);
    eq(decodeUtf8(result.output), "YWJj");
    const r2 = recipe([["To Upper Case"], ["To Base64"]]);
    r2[0].breakpoint = true;
    const result2 = await bakeRecipe(encodeUtf8("abc"), r2);
    eq(decodeUtf8(result2.output), "ABC");
    eq(result2.stoppedAtBreakpoint, 0);
    const result3 = await bakeRecipe(encodeUtf8("abc"), r2, { ignoreBreakpoints: true });
    eq(decodeUtf8(result3.output), "QUJD");
  });
  await check("Error reporting", async () => {
    const r = recipe([["JSON Beautify"]]);
    const result = await bakeRecipe(encodeUtf8("{bad"), r);
    if (!result.error || result.errorOp !== "JSON Beautify") throw new Error("expected JSON error");
  });
  await check("Suggestion builder", async () => {
    const built = buildRecipeFromSuggestion([{ op: "To Base64", args: { urlSafe: true, bogus: 1 } }, { op: "Nope" }], makeId);
    eq(built.items.length, 1);
    eq(built.items[0].args.urlSafe, true);
    eq(built.skipped[0], "Nope");
  });
  await check("Binary display", async () => {
    const display = bytesToDisplay(new Uint8Array([0, 1, 2, 255]));
    eq(display.binary, true);
    includes(display.text, "00000000");
  });


  console.log(`${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

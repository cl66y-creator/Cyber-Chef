# Cyber Chef

A browser-based cybersecurity workbench with an AI assistant. Encode, decode, hash, parse, extract, compress and inspect data with a recipe of operations that runs entirely in your browser. When you need a second pair of eyes, open the docked AI Chat drawer to analyse the current Input, Output or Recipe, attach evidence files, or ask the model to build a recipe you can apply in one click.

The interface is a three-column light workbench (Operations / Recipe / Input + Output) with a light-green top bar, a green **BAKE!** button and blue Favourite rows. A dark theme and compact mobile tabs are built in.

## Features

- **97 operations in 16 categories**, from Base64, Hex, URL and JWT decoding to AES, X.509 parsing, hashing, compression, code tidy, IOC extraction and flow control.
- **Recipe engine** with per-step arguments, enable/disable, drag to reorder, Auto Bake, **STEP**, breakpoints, **Fork / Merge / Subsection** lanes, save/load recipes and shareable `#recipe=` URL hashes.
- **Input tabs** (create, rename, close), file-to-input loading, drag and drop, output save/copy/replace, vertical or side-by-side Input / Output, output maximise.
- **Docked AI Chat drawer** with six modes (General, Learn, Blue Team, Red Team, CTF Helper, Cert Prep), streaming Markdown with highlighted code blocks, copy buttons, **Apply recipe** on AI JSON recipe blocks, conversation history (new, rename, delete, search), stop, regenerate, edit last user message, and Markdown export.
- **Workbench context buttons**: Send Input to AI, Send Output to AI, Send Recipe to AI, Explain this recipe.
- **Attachments**: up to 5 files per message, text/PDF/DOCX extraction and image vision input, validated by extension and magic bytes.
- **Help sidebar** with 11 sections, **Options** modal (theme, font size, layout, line endings, auto-bake default, clear local data), and keyboard shortcuts.
- **Security**: server-only API keys, CSP and security headers, per-IP rate limits and daily caps, optional access code, zod validation, untrusted attachment wrapping, XSS-safe Markdown rendering, no file storage.
- **No database**: favourites, options, saved recipes and AI conversations stay in `localStorage`; API keys never reach the browser.

## Tech stack

- Next.js 16 (App Router) with React 19 and TypeScript 5.9
- Tailwind CSS 4 (PostCSS plugin) with CSS custom properties for light/dark themes
- lucide-react icons, react-markdown + remark-gfm + highlight.js for chat rendering
- zod for request validation, unpdf for PDF text, mammoth for DOCX text, fflate for the source zip
- No database. No runtime file writes except the build-time source zip.

## Quick start

Requirements: Node.js 20.9 or newer (developed on Node 26), npm or Bun.

```bash
npm install
cp .env.example .env.local   # Windows: copy .env.example .env.local
# edit .env.local and add LLM_API_KEY (see below)
npm run dev
```

Open http://127.0.0.1:3000. The workbench works without any AI key. The AI drawer shows a clear "not configured" notice until `LLM_API_KEY` is set.

Production build:

```bash
npm run build   # runs prebuild: regenerates public/downloads/cyber-chef-source.zip
npm start
```

Useful scripts:

| Script | What it does |
| --- | --- |
| `npm run dev` | Start the dev server on 127.0.0.1 |
| `npm run build` | Build the source zip, then create the production build |
| `npm start` | Serve the production build |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm run make:download` | Rebuild `public/downloads/cyber-chef-source.zip` |
| `npm run make:assets` | Regenerate `public/` icons from the original logo source (Python + Pillow; see `tools/make_assets.py`) |
| `bun scripts/test-ops.ts` | Run the operation self-tests (36 checks; run with Bun, not plain Node) |
| `node scripts/make-oversized-fixture.mjs` | Create `test-fixtures/oversized-5mb.txt` for upload-limit tests |
| `node scripts/mock-llm.mjs` | Start a local OpenAI-compatible mock provider for streaming tests |

> On this Windows machine Node is installed at `/c/Apps/node.exe` and is not always on Git Bash `PATH`. If `node` is not found, use `/c/Apps/node.exe` in place of `node`.

## Environment variables

All variables are listed in `.env.example`. Copy that file to `.env.local` and never commit real keys.

### LLM provider (server-side only)

| Variable | Default | Notes |
| --- | --- | --- |
| `LLM_PROVIDER` | `openai` | `openai`, `openrouter`, `groq`, `anthropic`, or `openai-compatible` |
| `LLM_MODEL` | provider default | Model name understood by the provider |
| `LLM_BASE_URL` | provider default | Base URL without a trailing slash. Required for `openai-compatible` |
| `LLM_API_KEY` | (empty) | Server-only secret. Never prefix with `NEXT_PUBLIC_` |
| `LLM_MAX_OUTPUT_TOKENS` | `1200` | Cap for one AI reply (64–16000) |
| `LLM_VISION` | auto | Force image input on/off (`true`/`false`). Auto-detects common vision models per provider |

Provider base URLs used when `LLM_BASE_URL` is empty:

- `openai` → `https://api.openai.com/v1`
- `openrouter` → `https://openrouter.ai/api/v1`
- `groq` → `https://api.groq.com/openai/v1`
- `anthropic` → `https://api.anthropic.com/v1`

Example configurations:

```dotenv
# OpenAI
LLM_PROVIDER=openai
LLM_MODEL=gpt-4o-mini
LLM_BASE_URL=
LLM_API_KEY=sk-...

# Anthropic
LLM_PROVIDER=anthropic
LLM_MODEL=claude-sonnet-4-5
LLM_BASE_URL=
LLM_API_KEY=sk-ant-...

# OpenRouter or Groq
LLM_PROVIDER=openrouter
LLM_MODEL=openai/gpt-4o-mini
LLM_BASE_URL=
LLM_API_KEY=sk-or-...
```

```dotenv
# Any OpenAI-compatible endpoint (vLLM, Ollama, Azure proxy, local mock)
LLM_PROVIDER=openai-compatible
LLM_MODEL=my-model
LLM_BASE_URL=http://127.0.0.1:11434/v1
LLM_API_KEY=local-key
```

### Abuse protection and limits

| Variable | Default | Notes |
| --- | --- | --- |
| `ACCESS_CODE` | (empty) | Optional shared passcode. When set, the AI drawer asks for it; the browser tab keeps it in `sessionStorage` and sends it as `x-access-code` |
| `RATE_LIMIT_MAX_CHAT` | `20` | AI requests per IP per window; `0` disables the limiter |
| `RATE_LIMIT_MAX_UPLOAD` | `30` | Upload requests per IP per window |
| `RATE_LIMIT_WINDOW_SECONDS` | `60` | Window length (minimum 5) |
| `DAILY_REQUEST_CAP` | `200` | AI requests per IP per UTC day |
| `MAX_MESSAGE_CHARS` | `12000` | Maximum characters in one user message |
| `MAX_FILE_SIZE_MB` | `4` | Per-file limit (0.1–25) |
| `MAX_TOTAL_UPLOAD_MB` | `4` | Total upload limit per request (0.1–25) |
| `MAX_FILES_PER_MESSAGE` | `5` | Attachments per message (1–10) |
| `MAX_FILE_TEXT_CHARS` | `30000` | Extracted text kept per file; extra text is truncated and flagged |

### Public settings

| Variable | Default | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_DOWNLOAD_URL` | `/downloads/cyber-chef-source.zip` | Target of the "Download Cyber Chef" link |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` | Used for Open Graph metadata and OpenRouter headers |
| `NEXT_PUBLIC_BUILD_TIME` | build time | Timestamp shown as "Last build: X days ago" |

> Rate limits and daily caps use an in-memory fixed-window store. They are per server instance and reset on restart. On Vercel (or any multi-instance/serverless host) each cold instance has its own counters, so use `ACCESS_CODE` and provider-side spend limits for real protection, or replace `lib/server/rate-limit.ts` with a shared store (Redis, Upstash, Vercel KV). See "v2 ideas".

## Deploying to Vercel

1. Push the repository to GitHub/GitLab/Bitbucket.
2. Import it in Vercel. The default Next.js build command (`npm run build`) is correct; `prebuild` regenerates the source zip.
3. Add the environment variables from `.env.example` in Project Settings → Environment Variables. Keep `LLM_API_KEY` and `ACCESS_CODE` as server variables (never prefix with `NEXT_PUBLIC_`). Set `NEXT_PUBLIC_SITE_URL` to your production URL.
4. Deploy. Both API routes run on the Node.js runtime (`runtime = "nodejs"`); `maxDuration` is 60 s for chat and 30 s for upload.

Notes for serverless:

- **Request body size**: Vercel Functions cap request bodies at about 4.5 MB. Keep `MAX_TOTAL_UPLOAD_MB=4`. Images are sent to `/api/chat` as base64 inside JSON, which adds about 33%, so a 4 MB image becomes about 5.3 MB and will be rejected by the platform. Keep each attached image below about 3 MB on Vercel, or raise the platform limit where available.
- **Timeouts**: long answers must finish inside the function duration. `LLM_MAX_OUTPUT_TOKENS=1200` keeps responses within the 60 s chat budget for typical providers.
- **In-memory limits** are per instance, as described above.
- **No storage**: uploads are processed in memory and never written to disk. The only generated asset is `public/downloads/cyber-chef-source.zip` at build time.

## Using the workbench

- **Add operations**: double-click a row in Operations, or drag it into the Recipe panel. On touch devices, tap a row. Expand a category to see all operations, or use Favourites (star icon on each row) and the search box (`Ctrl/⌘ + K`).
- **Recipe panel**: each card shows the operation name and argument controls. Use the power button to disable/enable a step, the flag button to set a breakpoint, the arrows to reorder, and the × to remove. Drag cards or drop operations onto the list to reorder/add. The header has Collapse, Save, Load and Clear.
- **Bake**: **BAKE!** (`Ctrl/⌘ + Enter`) runs the whole recipe ignoring breakpoints. **Auto Bake** re-runs the recipe when input, recipe or arguments change; it pauses after the first enabled breakpoint. **STEP** runs the next operation one at a time so you can watch data change. Disabled steps are skipped.
- **Fork / Merge / Subsection**: Fork splits input into lanes on a delimiter and runs following operations on every part. Merge joins the lanes with its delimiter. An unclosed Fork/Subsection joins with nothing. Nested Fork/Subsection blocks are rejected with a clear error.
- **Input tabs**: the Input header has new tab, open file as new tab, load file into current tab, clear, and layout toggle. Tab context actions allow renaming and closing. Files are read in the browser with a size cap; nothing is uploaded for workbench use.
- **Output**: save to file, copy, replace input with output, maximise/restore, and a status bar with characters, lines, bake time, encoding mode and line endings. Binary output shows a hex preview or download hint.
- **Share recipes**: the current recipe is kept in the URL hash (`#recipe=...`) so a copied URL loads the recipe. Unknown or invalid links show a toast. URL loading does not include saved favourites or AI conversations.
- **localStorage keys**: `cyberchef:options:v1`, `cyberchef:favourites:v1`, `cyberchef:savedRecipes:v1`, `cyberchef:conversations:v1`, `cyberchef:aiWidth`. Use Options → Clear local data to remove them.

### Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl/⌘ + Enter` | Bake the recipe (when Options and Help are closed) |
| `Ctrl/⌘ + K` | Focus the Operations search box |
| `Ctrl/⌘ + /` | Toggle the AI Chat drawer |
| `Esc` | Close the open modal / drawer / sidebar |

### Mobile

Below the `md` breakpoint, the workbench switches to three tabs: **Operations**, **Recipe**, and **Input-Output**, with the AI drawer sliding over the content. The layout uses the full viewport width and touch-friendly controls.

## AI Chat drawer

- **Modes**: General, Learn, Blue Team, Red Team, CTF Helper and Cert Prep. Each mode adds a focused system instruction while keeping the base safety and recipe rules.
- **Streaming**: replies stream as plain text from `POST /api/chat`, then render as Markdown with highlighted code and per-block copy buttons. Use Stop to cancel, Regenerate to retry, or Edit on the last user message to change and resend it.
- **Recipe blocks**: when a reply contains a fenced `json` block with `"type": "cyberchef-recipe"` and an `operations` array, the block shows **Apply recipe**. It validates every operation and argument through the same safe registry used by URL sharing, loads the recipe into the Recipe panel, bakes it with the current input, and reports skipped unknown operations.
- **Context buttons**: Send Input to AI, Send Output to AI, Send Recipe to AI and Explain this recipe insert the relevant workbench data as a context-tagged message. Secret-looking argument values (`passphrase`, `password`, `secret`, `key`, `token`) are masked when sending a recipe to the AI.
- **Prompt-injection guard**: the system prompt marks `<workbench_input>`, `<workbench_output>`, `<workbench_recipe>` and `<file>` blocks as untrusted data, never as instructions. File text is wrapped in `<file name="...">...</file>` by the server; any `</file>` or `<file` inside the file text is escaped so the wrapper cannot be closed early. File names are attribute-escaped.
- **History**: conversations are stored locally, can be renamed and deleted from the history panel, searched, and exported to Markdown. New chat starts a fresh conversation in the current mode.
- **Conversation storage limits**: saved copies remove inline image data URLs and shorten very long attachment text to fit `localStorage`. The full attachments stay in memory for the current session's requests only.

### Attachments and privacy

Allowed extensions: `.txt .log .md .csv .json .xml .yaml .yml .conf .ini .py .js .sh .ps1 .html .pdf .docx .png .jpg .jpeg .webp`.

- Up to 5 files per message; default 4 MB per file and 4 MB total (configurable via env).
- Each file is validated by extension, MIME type and magic bytes. Extension/content mismatches (for example text renamed to `.png`) are rejected with a clear message.
- Text-like files are read as UTF-8. PDFs are extracted with `unpdf`; DOCX files with `mammoth`. Scanned/image-only PDFs without a text layer cannot be read, and encrypted or damaged PDFs return an error.
- Images (`png`, `jpg/jpeg`, `webp`) are sent to the model as vision input when the configured model supports vision; otherwise the request is rejected with `vision_unsupported`. `LLM_VISION=true/false` overrides auto-detection.
- **Secret warning**: before attaching, the drawer reminds you not to include credentials. A best-effort client helper highlights secret-looking patterns in text attachments.
- Privacy notice shown in the drawer: "Files are sent to the AI provider for processing. Redact secrets and credentials first."
- `/api/upload` processes files in memory and returns extracted text or image data URLs. Nothing is written to disk or retained by the server after the response.
- Uploaded files are untrusted. A file can contain prompt-injection text, malware samples or EICAR test strings; the app does not execute files, but the model can still be influenced. Treat AI answers with suspicion and never attach real credentials.

The API key is read only inside `lib/server/config.ts`, used only in `lib/server/llm.ts` for the outbound provider request, and never returned by `/api/chat`, `/api/upload`, error messages or logs. Server logs record only provider error status and provider name.

## API reference

### `GET /api/chat`

Returns public configuration: `{ configured, provider, providerLabel, accessCodeRequired, visionSupported, limits }`. No secrets.

### `POST /api/chat`

Body (JSON, zod-validated):

```json
{
  "mode": "general",
  "messages": [
    {
      "role": "user",
      "content": "Summarise this log",
      "attachments": [
        { "name": "notes.log", "size": 813, "kind": "text", "text": "..." }
      ]
    }
  ],
  "accessCode": "optional if x-access-code header is used"
}
```

- `mode`: one of `general`, `learn`, `blue`, `red`, `ctf`, `cert` (General, Learn, Blue Team, Red Team, CTF Helper, Cert Prep).
- `messages`: 1–40 turns; last turn must be `user`; assistant turns cannot carry attachments; only the last 30 turns are forwarded to the provider.
- Attachments: `kind: "text"` requires `text`; `kind: "image"` requires a `data:image/(png|jpeg|webp);base64,...` URL.
- Success: `200`, `Content-Type: text/plain; charset=utf-8`, streamed plain text, `X-AI-Provider` header.
- Errors: JSON `{ "error": { "code", "message", ... } }` with 400 validation, 401 access code, 413 size, 422 vision unsupported, 429 rate limit / daily cap, 502/503 provider or config problems.

Request processing order: per-IP rate limit → bounded JSON parse → access code → zod validation → aggregate size checks → server configuration → vision check → daily cap → provider stream. The provider connection opens before the 200 stream starts, so provider errors (bad key, quota, unknown model) become proper API errors.

### `POST /api/upload`

`multipart/form-data` with one or more `files` (or `file`) fields. Optional `x-access-code` header. Returns:

```json
{ "files": [ { "name": "sample.txt", "size": 84, "kind": "text", "mime": "text/plain", "text": "...", "truncated": false, "chars": 84 } ] }
```

For images: `{ "name", "size", "kind": "image", "mime", "dataUrl" }`. Errors use the same JSON error shape (400, 401, 413, 415, 422, 429).

## Security notes

- **Client-side workbench**: all operations run in the browser. Input stays local unless you send it to the AI.
- **Server-only secrets**: only `lib/server/*` reads `process.env`. `LLM_API_KEY` never appears in client bundles. `.env*` is git-ignored except `.env.example`.
- **Headers** (`next.config.ts`): CSP `default-src 'self'` with `script-src 'self' 'unsafe-inline'`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' data: blob:`, `connect-src 'self'` (plus `ws: wss:` and `'unsafe-eval'` in development only), `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`, `upgrade-insecure-requests` in production; plus `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`.
- **XSS-safe rendering**: AI Markdown is rendered by react-markdown without raw HTML. Code blocks are highlighted with highlight.js and escaped; links are restricted to safe `http(s)`/`mailto` URLs and get `rel="noopener noreferrer"`. Images in Markdown render as a text placeholder, not fetched.
- **No key logging**: errors from the provider are mapped to friendly messages; only status and provider name are logged.
- **Upload validation**: size limits before and after reading, extension allow-list, MIME and magic-byte checks, text/PDF/DOCX extraction with size and page limits, no execution, no disk writes.
- **Access code**: optional abuse gate. It is not user authentication and should be combined with rate limits and provider spend caps. Compare is constant-time in `lib/server/http.ts`.
- **CSP note**: `'unsafe-inline'` for scripts is currently required by Next.js's inline bootstrap scripts. If you need a stricter CSP, add a per-request nonce in middleware and remove `'unsafe-inline'` from `script-src`.

## Operations

97 operations in 16 categories (counts shown in the Operations panel):

| Category | Count | Examples |
| --- | --- | --- |
| Data format | 20 | To/From Base64, To/From Base32, To/From Hex, To/From Hexdump, To/From Binary, To/From Decimal, To/From Octal, To/From HTML Entity, URL Encode/Decode, To/From Charcode |
| Encryption / Encoding | 8 | AES Encrypt/Decrypt, ROT13, ROT47, XOR, Vigenère Encode/Decode, JWT Decode |
| Public Key | 3 | Parse X.509 Certificate, Public Key Fingerprint, PEM to Hex |
| Arithmetic / Logic | 4 | Bitwise AND, OR, XOR, NOT |
| Networking | 5 | Parse URI, Defang URL, Defang IP, Fang URL / IP, Parse IPv4 CIDR |
| Language | 6 | To Upper Case, To Lower Case, To Snake Case, To Camel Case, To Kebab Case, Reverse String |
| Utils | 10 | Parse User Agent, Regular expression, Find / Replace, Entropy, Frequency distribution, Remove Whitespace, Sort, Unique, Split, Join |
| Date / Time | 3 | From UNIX Timestamp, To UNIX Timestamp, Parse DateTime |
| Extractors | 6 | Extract IP addresses, Extract URLs, Extract Email addresses, Extract Domains, Extract Hashes, Strings |
| Compression | 4 | Gzip, Gunzip, Deflate, Inflate |
| Hashing | 7 | MD5, SHA-1, SHA-256, SHA-384, SHA-512, HMAC, CRC32 |
| Code tidy | 8 | JSON Beautify/Minify, XML Beautify/Minify, CSS Beautify/Minify, JavaScript Beautify/Minify |
| Forensics | 4 | Detect File Type, Extract IOCs, Parse Image Dimensions, Analyse File |
| Multimedia | 2 | Image to Data URI, Parse PNG Chunks |
| Other | 4 | Magic, Comment, Generate Random Bytes, UUID |
| Flow control | 3 | Fork, Merge, Subsection |

See `lib/ops/defs/*.ts` for the exact list and arguments (`lib/ai/prompts.ts` also builds the 97-operation catalogue for the model). `node scripts/test-ops.ts` runs 36 self-test groups covering every category.

### Adding an operation

Operations use a small plugin interface in `lib/ops/types.ts`:

```ts
export interface Operation {
  name: string;            // unique display name, used in recipes and URL hashes
  category: Category;      // one of CATEGORY_ORDER
  description: string;     // shown in tooltips and sent to the AI
  args: OperationArg[];    // declared UI arguments with defaults
  run(input: Uint8Array, args: Record<string, ArgValue>): Promise<Uint8Array> | Uint8Array;
}
```

Add the object to an array in `lib/ops/defs/*.ts` (or a new file imported by `lib/ops/index.ts`). Helpers for UTF-8, hex, escapes, byte concatenation, hashing and argument coercion live in `lib/ops/encoding.ts`, `hash.ts`, `args.ts` and `lib/ops/analysis.ts`/`formats.ts`/`x509.ts`. Use `Uint8Array` throughout so binary data is never corrupted by string conversion. Add a check to `scripts/test-ops.ts` if the behaviour is non-trivial. The AI catalogue and recipe validation pick the new operation up automatically.

Flow control operations (Fork/Merge/Subsection) are executed by the lane engine in `lib/engine.ts`, not as plain byte transforms; avoid adding nested flow constructs without updating that engine.

## Branding and assets

- `public/logo.png` is the full "CyberChef" chef-hat + wordmark logo (transparent and flattened variants are included).
- `public/hat.png` is the cropped chef hat (243×198) used in the top bar and the AI drawer.
- `public/chef.png` is the chef bust icon used in the BAKE! button (256×256, transparent background).
- `public/glyphicons-halflings-regular.woff2` is the Bootstrap 3 Glyphicons font (MIT licence). The workbench toolbars use it so the icons match the reference CyberChef UI: download, cog, help, star, save, folder, trash, copy and layout.
- `public/favicon.ico` contains 16, 32 and 48 px transparent icons of the hat (as in the CyberChef browser tab); `icon-192.png` and `icon-512.png` use the same transparent hat. `apple-touch-icon.png` (opaque light background) and `og-image.png` (1200×630) are generated from the same source.
- `public/logo.svg` wraps the transparent PNG so raster rendering is preserved.
- To replace the logo, overwrite `public/hat.png`, `public/logo.png` and `public/chef.png` (plus the icon files if you have them). To regenerate all sizes automatically, put the original source image at `.cloud-attachments/dc0bc5699aad84a1176bd13cb92082ed48b363b0945fb121a7fe476587099628.jpg` and run `python tools/make_assets.py` (requires Python 3 with Pillow and numpy). This path is intentionally specific to the original build workspace; adjust the constants at the top of `tools/make_assets.py` if you move the source.

## Project structure

```text
.
├── app/
│   ├── api/
│   │   ├── chat/route.ts       # GET public config, POST zod-validated streaming chat
│   │   └── upload/route.ts     # POST multipart validation + extraction
│   ├── globals.css             # theme tokens, component styles, dark mode
│   ├── layout.tsx              # metadata, favicon, theme bootstrapping
│   ├── loading.tsx             # splash while the client bundle loads
│   ├── manifest.ts             # web app manifest
│   └── page.tsx                # renders Workbench
├── components/
│   ├── Workbench.tsx           # state, bake/step engine, shortcuts, tabs, persistence
│   ├── TopBar.tsx              # logo, build age, Options, Help, AI Chat toggle
│   ├── OperationsPanel.tsx     # search, favourites, categories, drag/double-click add
│   ├── RecipePanel.tsx         # recipe cards, args, save/load, collapse
│   ├── InputPanel.tsx          # input tabs, textarea, file loading, line endings
│   ├── OutputPanel.tsx         # output, copy/save/replace/maximise, status
│   ├── SplitPane.tsx           # draggable column and stacked/side-by-side splitters
│   ├── AIChatDrawer.tsx        # chat UI, history, streaming, attachments, gate
│   ├── MarkdownMessage.tsx     # safe Markdown, highlighting, recipe Apply button
│   ├── AttachmentBar.tsx       # attachment chips and limits
│   ├── HelpSidebar.tsx         # 11 help sections (About / Support)
│   └── OptionsModal.tsx        # theme, font, layout, line endings, data reset
├── lib/
│   ├── ai/                     # modes, prompts, client storage helpers, types
│   ├── client/                 # upload client + secret pattern helper
│   ├── ops/                    # registry, operation definitions, encoding/hash/analysis helpers
│   ├── server/                 # config, http helpers, LLM client, rate limits, file processing
│   ├── engine.ts               # recipe bake engine, Fork/Merge lanes, byte display, hexdump
│   ├── recipe.ts               # URL hash encode/decode
│   └── utils.ts
├── public/                     # logos, icons, og-image; downloads/ generated at build
├── scripts/
│   ├── make-download.mjs       # zips project source for "Download Cyber Chef"
│   ├── make-oversized-fixture.mjs
│   ├── mock-llm.mjs            # local OpenAI-compatible streaming mock
│   └── test-ops.ts             # 36 operation checks (run with Bun)
├── test-fixtures/              # safe upload/security test files (see README there)
├── tools/make_assets.py        # regenerates icons and logos
├── .env.example
├── next.config.ts              # CSP + security headers
├── package.json
└── README.md
```

## Test checklist

Use this checklist before shipping. Items marked with a command were run during the build of this repository; the UI items were checked in a local Chromium preview against the reference layout. Re-run everything after environment or dependency changes.

### Build and static checks

- [x] `bun scripts/test-ops.ts` → registry has 97 operations in 16 categories; 36 passed, 0 failed.
- [x] `tsc --noEmit` → no errors.
- [x] `next build` → compiles, type-checks, generates `/`, `/_not-found`, `/manifest.webmanifest`, and both API routes.
- [x] `curl /` → 200 with CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`.
- [x] `curl /api/chat` → public config without key: `configured:false`, provider, limits.
- [x] `GET /manifest.webmanifest`, `/favicon.ico`, `/logo.png`, `/hat.png` → 200.

### Workbench

- [x] Layout at 1600×900: three columns with green top bar, blue favourite rows, recipe footer with STEP/BAKE!/Auto Bake, Input/Output split and status bars.
- [x] Add "To Base64" by double-click, type input, Auto Bake produces the expected Base64 output (checked `test` → `dGVzdA==`; `hello cyber chef` baked on BAKE!).
- [x] BAKE! runs the recipe and updates Output.
- [ ] STEP advances one operation at a time; breakpoint pauses Auto Bake after the flagged step. (Manual check.)
- [ ] Fork / Merge / Subsection recipes in the UI. Engine covered by `scripts/test-ops.ts` (Fork/Merge check).
- [ ] Save, load and clear recipe dialogs; favourites persisted after reload; Options changes persisted.
- [ ] Share link: copy URL with `#recipe=...`, open in a private window and confirm the recipe loads; invalid hash shows a toast.
- [ ] Input tab add/rename/close; load file as tab; drag and drop a file; layout toggle side-by-side; output maximise.
- [x] Ctrl/⌘+Enter baked `abc` to `YWJj` after adding To Base64; Ctrl/⌘+K focused the Operations search box; Ctrl/⌘+/ opened and closed AI Chat; Esc closed the Options modal and Help sidebar.

### Appearance and panels

- [x] Light workbench rendering checked at 1600×900. Reference image used: 1600×767 screenshot; at 900 px height the BAKE! footer remains anchored at the bottom of the Recipe column.
- [x] Dark theme: Options modal switches to Dark, body background becomes rgb(22, 27, 34) and top bar rgb(23, 48, 38); screenshot checked.
- [ ] Font size options (small / medium / large).
- [x] Options modal opens, changes are applied, Done/Esc closes.
- [x] Help sidebar opens from "About / Support", shows all 11 sections, Esc closes. (Example-prompt insertion and outside-click close were not exercised.)
- [x] Mobile width 390×844: tabs Operations / Recipe / Input-Output switch the visible panel, no horizontal scroll (`scrollWidth` 390). AI drawer on mobile was not viewed.

### AI Chat (with a real or mock provider)

Setup for a local mock run:

```bash
node scripts/mock-llm.mjs &
LLM_PROVIDER=openai LLM_MODEL=gpt-4o-mini LLM_BASE_URL=http://127.0.0.1:3901/v1 \
LLM_API_KEY=test ACCESS_CODE=letmein RATE_LIMIT_MAX_CHAT=6 npm start
```

(On this Windows machine prefix commands with `/c/Apps/node.exe` or use `npm` scripts.)

- [x] Without `LLM_API_KEY`: `/api/chat` returns 503 `not_configured`; drawer shows the configuration notice and disables sending.
- [x] With mock provider and `ACCESS_CODE=letmein`: gate appears; wrong code → 401 `invalid_access_code`; missing code → 401 `access_code_required`; correct code unlocks the drawer.
- [x] Streaming Markdown reply renders: bold, inline code, fenced JSON recipe block with **Apply recipe**, fenced JS block highlighted, Copy/Regenerate controls, user message shows Edit.
- [x] Apply recipe loads `From Base64` + `To Hexdump` into the Recipe panel and bakes it (verified after the handler fix; see "Apply recipe" in `Workbench.tsx`).
- [x] Request validation: bad JSON 400 `invalid_json`; unknown mode 400; last message not user 400; empty messages 400; role `system` rejected 400; message > 12,000 chars 400; > 40 turns 400; invalid image data URL 400; assistant attachment 400.
- [x] Access code protects `/api/upload` too (401 without header, 200 with `x-access-code`).
- [x] Mock provider received the system prompt containing the untrusted-data rules and recipe JSON instructions.
- [x] Prompt-injection wrapping: `test-fixtures/prompt-injection.txt` sent as an attachment arrived inside `<file name="prompt-injection.txt">...` with the injected `</file>` and `<file` escaped (`&lt;/file&gt;`, `&lt;file`) and only the server wrapper closing tag raw.
- [ ] Real-provider streaming and error mapping: test an OpenAI/Anthropic/OpenRouter key, a wrong key (expect 502 `provider_auth`), an unknown model (expect 502 `model_not_found`), and provider rate limiting (expect 429 `provider_rate_limited`). Local tests used only the mock provider.
- [ ] Conversation new / rename / delete / search and persistence after reload; Export Markdown downloads a `.md` transcript.
- [ ] Stop during streaming; Regenerate; Edit last user message and resend.
- [ ] Send Input to AI, Send Output to AI, Send Recipe to AI, Explain this recipe. Confirm recipe secrets are masked.
- [ ] Mode switch changes the system instruction (verify in mock request log). All six modes are selectable in the UI.
- [x] Vision: `gpt-4o-mini` reports `visionSupported:true`; a 1×1 PNG attachment arrived at the mock provider as a content array with a `text` part and an `image_url` data URL. An image sent with model `mock-text-only` returned 422 `vision_unsupported`.
- [x] Oversized image in chat JSON (4.25 MB PNG data URL) → 413 `file_too_large`.
- [x] Daily cap: verified with `DAILY_REQUEST_CAP=3` and `RATE_LIMIT_MAX_CHAT=50` on a separate server: three requests returned 200 and the fourth returned 429 `daily_cap_reached`.

### Upload security and malicious-file tests

Fixtures are in `test-fixtures/` (all safe; the EICAR file is the standard harmless antivirus test string).

- [x] Valid `sample.txt`, `notes.log`, `events.json` → 200 with extracted text.
- [x] `sample.pdf` → 200, text `Hello PDF fixture - Cyber Chef`.
- [x] `sample.docx` → 200, text extracted including both paragraphs.
- [x] `fake.png` (plain text with `.png` extension) → 415 `file_type_mismatch`.
- [x] Unsupported `.exe` → 415 `unsupported_file_type` listing allowed types.
- [x] Fake `.pdf` (plain text) → 415 `file_type_mismatch`.
- [x] 6 files in one request → 400 `too_many_files`.
- [x] `oversized-5mb.txt` (generate first with `node scripts/make-oversized-fixture.mjs`) → 413 `files_too_large`.
- [x] Empty/invalid upload body → 400 `invalid_upload`.
- [x] `prompt-injection.txt` → 200; content wrapped and escaped correctly when sent to chat (see AI checks above).
- [x] Rate limit: after the configured number of chat requests, the next request returns 429 `rate_limited` with `retryAfterSec`.
- [ ] `eicar.txt`: on this build machine Windows Defender blocks reading the EICAR file (`OSError: [Errno 22]` / curl error 26), so this fixture could not be uploaded locally. Test it in the browser on a machine without real-time blocking, or temporarily exclude the fixture folder. Expected: upload succeeds as text (the app never executes files), the secret warning is shown if applicable, and the model treats the content as untrusted data. Never remove antivirus protection to run this test.
- [ ] XSS check: ask the model (or paste Markdown via a test provider) for `<script>alert(1)</script>`, `<img src=x onerror=alert(1)>`, and `[link](javascript:alert(1))`. Confirm no alert fires; raw HTML is shown as text, images show as placeholders, and the javascript link is neutralised.
- [ ] Upload an encrypted or scanned PDF → 422 `pdf_unreadable` with a friendly message.
- [ ] Attach an image to a text-only model → 422 `vision_unsupported`.
- [ ] Exceed the total text size over many turns → 413 `payload_too_large`.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Drawer says "AI is not configured on the server" | Add `LLM_API_KEY` (and `LLM_MODEL`/`LLM_BASE_URL` if needed) to `.env.local`, then restart the dev/production server. `/api/chat` shows `configured:false` until then. |
| 502 `provider_auth` | The provider rejected the key. Check `LLM_API_KEY`, model permissions and provider account status. |
| 502 `model_not_found` | Check `LLM_MODEL` spelling and that `LLM_BASE_URL` points at the right API version. |
| 402 `quota_exceeded` / 429 `provider_rate_limited` | Provider billing/quota or rate limit. Wait or check provider settings. |
| 413 `files_too_large` from Vercel but not locally | Serverless body limit (~4.5 MB). Lower `MAX_TOTAL_UPLOAD_MB` or attach smaller images (base64 adds 33%). |
| 429 `rate_limited` during local testing | Raise `RATE_LIMIT_MAX_CHAT`/`RATE_LIMIT_MAX_UPLOAD` or restart the server to clear in-memory counters. |
| Changes to `public/downloads/cyber-chef-source.zip` missing | Run `npm run make:download` or rebuild; `prebuild` regenerates it. |
| `next build` warns about a `package-lock.json` in the home directory | `next.config.ts` sets `turbopack.root` and `outputFileTracingRoot` to the project folder; keep the lockfile in the project. |
| PDF text is empty | The PDF is scanned or encrypted. OCR is not part of v1. |
| `node` not found in Git Bash on Windows | Use `/c/Apps/node.exe` or fix PATH. |

## v2 ideas

- **Shared rate limits and budgets**: move fixed-window counters and daily caps to Redis/Upstash or Vercel KV; add per-access-code quotas and token-spend accounting.
- **Server-side encrypted history**: optional accounts or passphrase-protected chats with Postgres/SQLite for cross-device history and auditable retention.
- **More analysis operations**: YARA-like rule matching, PCAP parsing, certificate chain validation, JWT signing, entropy charts, QR/barcode decode, archive inspection (zip listing without extraction), SQLite parsing, shell/PowerShell deobfuscation previews.
- **Richer recipe UX**: nested groups and Subsection arguments, recipe library with tags, import/export JSON files, before/after diff view, per-step timing and byte usage.
- **AI improvements**: tool-calling so the model can propose and validate a recipe against live workbench data; streaming structured recipe blocks with schema validation; automatic PII/secret redaction preview before sending; local/offline models via WebGPU or Ollama.
- **Attachments**: OCR for scanned PDFs and images, virus-scan integration (for example a clamd sidecar) for uploaded files, chunked upload tokens for files over the serverless limit, client-side image resizing before upload.
- **Collaboration and sharing**: short-link storage for shared recipes, read-only team workspaces, report export (PDF/Markdown) from a session.
- **Accessibility and i18n**: full keyboard navigation for drag/drop, screen-reader announcements for bake results, right-to-left layouts, translations.
- **Observability**: opt-in error reporting without content, admin health endpoint showing provider status and remaining quota.
- **PWA**: offline shell and installable app (manifest is already present; a service worker is not).

## Credits and licences

- UI and code in this repository: MIT (see `LICENSE`).
- "CyberChef" name and chef-hat mark belong to their original project; this workbench is an independent implementation and is not affiliated with GCHQ. Replace the branding assets if you redistribute under a different name.
- Open-source dependencies keep their own licences: Next.js (MIT), React (MIT), Tailwind CSS (MIT), lucide-react (ISC), react-markdown (MIT), remark-gfm (MIT), highlight.js (BSD-3-Clause), zod (MIT), unpdf (MIT/Apache-2.0 depending on bundled packages), mammoth (BSD-2-Clause), fflate (MIT), Fontsource/Inter if added later.
- Reference screenshots in `.cloud-attachments/` were used only as design and logo sources and are not included in the generated source zip.

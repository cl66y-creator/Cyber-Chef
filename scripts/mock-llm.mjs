// Minimal OpenAI-compatible mock server for local testing of /api/chat streaming.
// Usage:
//   node scripts/mock-llm.mjs            (listens on http://127.0.0.1:3901)
//   LLM_PROVIDER=openai LLM_MODEL=gpt-4o-mini LLM_BASE_URL=http://127.0.0.1:3901/v1 LLM_API_KEY=test npm start
// The last request body is written to the OS temp folder as cyber-chef-mock-last.json.
import { createServer } from "node:http";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PORT = Number(process.env.MOCK_LLM_PORT || 3901);
const REPLY = [
  "Here is a short answer with **markdown** and `inline code`.\n\n",
  "```json\n",
  JSON.stringify(
    {
      type: "cyberchef-recipe",
      name: "Decode Base64 then Hex dump",
      operations: [
        { op: "From Base64", args: {} },
        { op: "To Hexdump", args: {} },
      ],
    },
    null,
    2,
  ),
  "\n```\n\n",
  "```js\nconsole.log('hello from mock');\n```\n\n",
  "Done.",
];

createServer((req, res) => {
  if (req.method !== "POST" || !req.url?.endsWith("/chat/completions")) {
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { message: "not found" } }));
    return;
  }
  let raw = "";
  req.on("data", (chunk) => (raw += chunk));
  req.on("end", () => {
    try {
      writeFileSync(join(tmpdir(), "cyber-chef-mock-last.json"), raw);
    } catch {
      // Best-effort logging only.
    }
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
    let i = 0;
    const timer = setInterval(() => {
      if (i >= REPLY.length) {
        res.write("data: [DONE]\n\n");
        res.end();
        clearInterval(timer);
        return;
      }
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: REPLY[i] } }] })}\n\n`);
      i += 1;
    }, 120);
    res.on("close", () => clearInterval(timer));
  });
}).listen(PORT, "127.0.0.1", () => {
  console.log(`[mock-llm] listening on http://127.0.0.1:${PORT}`);
});

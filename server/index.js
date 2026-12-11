import express from "express";
import dotenv from "dotenv";

const envResult = dotenv.config({ path: ".env.local" });
if (envResult.error) {
  console.warn("Could not read .env.local from the app folder. Check that it is beside package.json.");
} else {
}

// Load the handlers only after .env.local has populated process.env. With ESM,
// static imports run before this file's other statements.
const [{ default: ingest }, { default: chat }, { default: analyze }, { default: embed }, { colabEnabled }] = await Promise.all([
  import("../api/ingest.js"),
  import("../api/chat.js"),
  import("../api/analyze.js"),
  import("../api/embed.js"),
  import("../api/shared.js"),
]);
console.log(`AI backend: ${colabEnabled ? "Colab notebook bridge configured" : "Hugging Face / Gemini API fallback"}`);

const app = express();
app.use(express.json({ limit: "5mb" }));

app.get("/api/health", (_req, res) => res.json({ ok: true, name: "RAGzilla API" }));
app.post("/api/ingest", (req, res) => ingest(req, res));
app.post("/api/chat", (req, res) => chat(req, res));
app.post("/api/analyze", (req, res) => analyze(req, res));
app.post("/api/embed", (req, res) => embed(req, res));

const port = Number(process.env.API_PORT || 3001);
app.listen(port, "127.0.0.1", () => {
  console.log(`RAGzilla API ready at http://127.0.0.1:${port}`);
});

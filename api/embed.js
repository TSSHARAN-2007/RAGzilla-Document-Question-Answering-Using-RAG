import { embedBatch, reply } from "./shared.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return reply(res, 405, { error: "Use POST." });
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    const text = String(body?.text || "").trim().slice(0, 3000);
    if (!text) return reply(res, 400, { error: "Enter a question to search your sources." });
    const [embedding] = await embedBatch([text]);
    return reply(res, 200, { embedding });
  } catch (error) {
    return reply(res, 500, { error: error instanceof Error ? error.message : "Could not search your sources." });
  }
}

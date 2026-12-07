import { bearer, clientFor, embedBatch, reply, userFor } from "./shared.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return reply(res, 405, { error: "Use POST." });
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    const title = String(body?.title || "Untitled PDF").slice(0, 180);
    const chunks = body?.chunks;
    if (!Array.isArray(chunks) || chunks.length < 1 || chunks.length > 250) return reply(res, 400, { error: "Upload must contain between 1 and 250 text chunks." });
    if (chunks.some(c => typeof c.text !== "string" || c.text.length > 4000 || !Number.isFinite(Number(c.page)))) return reply(res, 400, { error: "The PDF text chunks are invalid." });
    const embeddings = [];
    for (let i = 0; i < chunks.length; i += 16) embeddings.push(...await embedBatch(chunks.slice(i, i + 16).map(c => c.text)));
    const token = bearer(req);
    const user = await userFor(token);
    if (!user) return reply(res, 200, { mode: "guest", document: { title, chunks: chunks.map((c, i) => ({ ...c, title, embedding: embeddings[i] })) } });
    const db = clientFor(token);
    const { data: doc, error: docError } = await db.from("documents").insert({ user_id: user.id, title, page_count: Math.max(...chunks.map(c => Number(c.page))) }).select("id").single();
    if (docError || !doc) throw new Error(docError?.message || "Could not create document record.");
    const rows = chunks.map((c, i) => ({ document_id: doc.id, user_id: user.id, title, page: Number(c.page), content: c.text, embedding: `[${embeddings[i].join(",")}]` }));
    for (let i = 0; i < rows.length; i += 100) {
      const { error } = await db.from("document_chunks").insert(rows.slice(i, i + 100));
      if (error) throw new Error(error.message);
    }
    return reply(res, 200, { mode: "signed_in", document: { id: doc.id, title, pageCount: Math.max(...chunks.map(c => Number(c.page))), chunkCount: chunks.length } });
  } catch (e) { return reply(res, 500, { error: e instanceof Error ? e.message : "Unable to process this PDF." }); }
}

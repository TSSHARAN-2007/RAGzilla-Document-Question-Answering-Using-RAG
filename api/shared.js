import { createClient } from "@supabase/supabase-js";

export const env = {
  supabaseUrl: process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "",
  supabaseKey: process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "",
  geminiKey: process.env.GEMINI_API_KEY || "",
  hfToken: process.env.HF_TOKEN || "",
  colabApiUrl: process.env.COLAB_API_URL || "",
  colabApiToken: process.env.COLAB_API_TOKEN || "",
};
export const colabEnabled = Boolean(env.colabApiUrl && env.colabApiToken);
async function colabPost(path, payload) {
  if (!colabEnabled) throw new Error("Colab bridge is not configured. Set COLAB_API_URL and COLAB_API_TOKEN in .env.local.");
  let response;
  try {
    response = await fetch(`${env.colabApiUrl.replace(/\/+$/, "")}${path}`, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.colabApiToken}` },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(55000),
    });
  } catch (error) {
    throw new Error(`Could not reach the Colab notebook API. Confirm the Colab cell is still running and COLAB_API_URL is current. ${error instanceof Error ? error.message : ""}`);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.detail || data?.error || `Colab notebook API failed (${response.status}).`);
  return data;
}
export const colabRag = (question, mode, chunks) => colabPost("/rag", { question, mode, chunks });
export function bearer(req) { const h = req.headers.authorization || ""; return h.startsWith("Bearer ") ? h.slice(7) : ""; }
export function clientFor(token) {
  if (!env.supabaseUrl || !env.supabaseKey) throw new Error("Supabase server environment variables are missing.");
  return createClient(env.supabaseUrl, env.supabaseKey, token ? { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } } : { auth: { persistSession: false } });
}
export async function userFor(token) {
  if (!token) return null;
  const { data, error } = await clientFor().auth.getUser(token);
  if (error || !data.user) throw new Error("Your sign-in session expired. Please sign in again.");
  return data.user;
}
export async function embedBatch(texts) {
  if (colabEnabled) {
    const data = await colabPost("/embed", { texts });
    if (!Array.isArray(data.embeddings) || data.embeddings.length !== texts.length || data.embeddings.some(row => !Array.isArray(row) || row.length !== 384)) {
      throw new Error("Colab returned an invalid MiniLM embedding result.");
    }
    return data.embeddings.map(row => row.map(Number));
  }
  if (!env.hfToken) throw new Error("HF_TOKEN is missing. Add a Hugging Face read token to .env.local.");
  const url = "https://router.huggingface.co/hf-inference/models/sentence-transformers/all-MiniLM-L6-v2/pipeline/feature-extraction";
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.hfToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ inputs: texts, normalize: true, truncate: true }),
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    if (response.status === 401 || response.status === 403) {
      throw new Error(`Hugging Face rejected HF_TOKEN (${response.status}). Use a fine-grained token with “Make calls to Inference Providers” permission. ${detail}`);
    }
    if (response.status === 402 || response.status === 429) {
      throw new Error(`Hugging Face inference quota/credits issue (${response.status}). Check your Inference Providers usage and credits. ${detail}`);
    }
    throw new Error(`Hugging Face embeddings failed (${response.status}). ${detail || "Check the token and model availability."}`);
  }
  const data = await response.json();
  const rows = data;
  if (rows.length !== texts.length) throw new Error("Embedding service returned an unexpected result.");
  return rows.map((row) => {
    let vector = row;
    // Some feature-extraction responses include a leading batch dimension or
    // token-level vectors; reduce those forms to one 384-d vector per input.
    while (Array.isArray(vector) && vector.length === 1 && Array.isArray(vector[0]) && Array.isArray(vector[0][0])) vector = vector[0];
    if (Array.isArray(vector) && vector.length > 0 && Array.isArray(vector[0])) {
      const tokenVectors = vector;
      vector = Array.from({ length: 384 }, (_, j) => tokenVectors.reduce((sum, token) => sum + Number(token[j] || 0), 0) / tokenVectors.length);
    }
    if (!Array.isArray(vector) || vector.length !== 384) throw new Error("Hugging Face returned an unexpected MiniLM embedding shape. Please retry or check the selected model.");
    return vector.map(Number);
  });
}
export function cosine(a, b) {
  let dot = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; }
  return dot / (Math.sqrt(aa) * Math.sqrt(bb) || 1);
}
export async function gemini(prompt, { json = false, maxOutputTokens = 6000, direct = false } = {}) {
  if (colabEnabled && !direct) {
    const data = await colabPost("/generate", { prompt, json, max_output_tokens: maxOutputTokens });
    return String(data.text || "").trim() || "The Colab notebook returned an empty answer.";
  }
  if (!env.geminiKey) throw new Error("GEMINI_API_KEY is missing. Add your Google AI Studio key to .env.local.");
  const requestModel = async model => {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${env.geminiKey}`;
    const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, maxOutputTokens, ...(json ? { responseMimeType: "application/json" } : {}) } }) });
    const data = await response.json().catch(() => ({}));
    return { response, data };
  };
  const { response, data } = await requestModel("gemini-3.5-flash-lite");
  if (!response.ok) throw new Error(data?.error?.message || `Gemini request failed (${response.status}).`);
  return (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("\n").trim() || "I could not generate an answer from those sources.";
}
export function reply(res, status, body) { res.status(status).json(body); }

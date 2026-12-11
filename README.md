# RAGzilla

RAGzilla is a small Vercel-ready document-questioning app based on the three-stage notebook workflow: extract PDF text with page numbers, retrieve relevant chunks with the same `all-MiniLM-L6-v2` embedding model, then answer with Gemini and clickable citations.

## Included

- Coffee-and-wood color palette, larger readable type, PDF drag-and-drop, source selection, page-level citation previews, and voice dictation in supported browsers.
- Upload up to 50 PDF documents in one browser workspace. Guest-source search ranks passages in the browser before sending only the best matches for answer generation.
- RAG answers grounded in selected PDFs, plus summarize, quiz, compare, and explain-simply modes.
- Smart Checklist Generator creates evidence-linked questions, supports Yes/Partially/No/Not applicable/Other answers, and calculates completion and self-review scores.
- Compliance Gap Review compares selected documents with requirements pasted by the user, reports evidence gaps and risk levels, and suggests improvements. It is an evidence-based aid, not a certification.
- Action Plan Generator turns document findings into prioritized tasks with suggested owner roles and target dates.
- Guest mode: uploaded text and vectors stay in browser memory; guest chats are not written to Supabase.
- Signed-in mode: Supabase email magic-link authentication; document chunks, vectors, chats, citations, and generated workflow reports are saved under the signed-in user with row-level security. Guest workflow reports remain temporary.
- Vercel serverless endpoints for document ingestion and grounded chat. Gemini and Hugging Face credentials stay server-side.
- Optional live Colab bridge in `colab/RAGzilla_Colab_API.ipynb`: the website can call the notebook's MiniLM embeddings, FAISS retrieval, and Gemini generation/citation review.
- Three black tiger claw marks on a coffee-brown favicon.

## Setup

1. Install Node.js 20 or newer.
2. Copy `.env.example` to `.env.local`. Fill in the Supabase publishable/anon key, Gemini API key, and Hugging Face read token. The Supabase project URL is prefilled for the linked RAGzilla project. Never put a Supabase `service_role` key or provider secret in a `VITE_` variable.
3. Install packages and run the site plus API locally from PowerShell:

   ```bash
   npm install
   npm run dev
   ```

   This starts the Vite site and a local Express API together. Open the `Local` URL Vite prints (usually `http://localhost:5173`). No Vercel CLI or deployment is needed for local use.

4. In Supabase, open **SQL Editor**, paste and run [`supabase/migrations/001_ragzilla.sql`](supabase/migrations/001_ragzilla.sql). It creates the RAGzilla tables, vector-search function, per-user RLS policies, and the signed-in-only `analysis_runs` table. The migration has not been applied for you.
5. In Supabase Auth settings, enable email sign-in and set the Site URL to `https://ragzilla.vercel.app` (add your local and production app URLs to the redirect URL allowlist). The built-in Supabase email sender uses a sign-in link by default. For a copy-and-paste OTP instead, configure custom SMTP or a Send Email hook and set the Magic Link or OTP template to include `{{ .Token }}`; Supabase requires email OTPs to be 6–10 digits.
6. To deploy later on Vercel, import the folder and set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `GEMINI_API_KEY` and `HF_TOKEN` only when you are not using the Colab bridge. With Colab configured, keep the Gemini key in Colab Secrets. The same JavaScript API handlers are available as Vercel Functions in `api/`.

## Connect the website to the Colab notebooks

1. Open `colab/RAGzilla_Colab_API.ipynb` in Google Colab and add three Colab Secrets: `GEMINI_API_KEY`, `NGROK_AUTH_TOKEN`, and `RAGZILLA_API_TOKEN`. Enable notebook access for all three. Use a long random value for `RAGZILLA_API_TOKEN`.
2. Run the install cell, then the API cell. Keep this Colab runtime running. Copy the printed temporary URL.
3. Set `COLAB_API_URL` to that URL and `COLAB_API_TOKEN` to the same random bridge token in the app's `.env.local`, then restart `npm run dev`.
4. With both Colab variables set, PDF ingestion embeddings, chat retrieval/answering, and the checklist/compliance/action-plan generation are sent to the Colab API. It uses the notebook's `all-MiniLM-L6-v2`, FAISS `IndexFlatIP`, and Gemini model. Supabase continues to store signed-in documents and analysis history. Leave the Colab variables blank to use the existing Hugging Face/Gemini API fallback.

The Colab tunnel URL is temporary and changes when that runtime restarts. Update `COLAB_API_URL` and restart the web server after each restart. The bridge token is a secret: keep it out of GitHub, browser code, and screenshots. Text from selected documents is sent to your active Colab session for analysis. For a deployed website, configure the same two `COLAB_API_*` server environment variables in the deployment settings; the Colab runtime still needs to remain active and reachable.

## PDF and model notes

The browser extracts selectable text with PDF.js and preserves page numbers. Pages without a useful text layer are rendered and OCR'd with Tesseract.js (English). The first OCR run needs an internet connection to fetch the OCR worker and language model. OCR is slower than text extraction; the app supports up to 80 scanned pages per PDF and 250 extracted chunks. The overall PDF limit is 20 MB and 250 pages per PDF, with up to 50 PDFs in a workspace. Original PDF files are not uploaded or retained. Signed-in users store extracted passages and vectors in Supabase; guest documents stay in the current browser memory session.

The app uses the notebook's `all-MiniLM-L6-v2` model and its 384-dimensional vectors. When Colab is connected, the notebook handles retrieval and drafts one grounded answer; the backend calls Gemini 3.5 Flash-Lite only to verify that draft against the question and cited evidence. Gemini 3.5 Flash-Lite is the only Gemini model configured. If Colab is not connected, the serverless API uses the same Flash-Lite model for a direct answer and review. Keep the Gemini key in Colab Secrets for Colab-backed use. Only configure it in server-side deployment settings if the Colab bridge is disabled; never place it in browser code.

If Hugging Face returns an error, check that `.env.local` is in the same folder as `package.json`, that the variable is named `HF_TOKEN` and its value starts with `hf_`, and that the fine-grained token has **Make calls to Inference Providers** permission. Restart `npm run dev` after editing `.env.local`; the API server reads the file on startup. Error messages include the HTTP status and provider response without showing the token.

## Five extra capabilities in this build

1. Clickable citations open the source excerpt and page number.
2. Select multiple PDFs and compare evidence across them.
3. Create a short quiz with answer keys from your sources.
4. Switch between answer, summary, compare, and plain-language explanation modes.
5. Keep guest work temporary while signed-in users get account-scoped document and chat memory.

These are implementation features for this project, not a verified feature-by-feature comparison with another product.

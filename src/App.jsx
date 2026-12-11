import { useEffect, useRef, useState } from "react";
import { Activity, ArrowDownToLine, ArrowRight, BookOpen, Check, ChevronDown, CircleHelp, FilePlus2, FileText, Files, Fingerprint, Layers3, Lightbulb, LoaderCircle, LogIn, LogOut, Menu, MessageSquareText, Mic, MicOff, PanelLeftClose, Plus, Search, Send, ShieldCheck, Sparkles, Trash2, Upload, X } from "lucide-react";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { supabase, supabaseReady } from "./lib/supabase";
import WorkflowDialog from "./WorkflowDialog";

const modes = [
  { id: "answer", label: "Ask", icon: MessageSquareText, prompt: "Ask anything about your documents..." },
  { id: "summary", label: "Summarize", icon: BookOpen, prompt: "Summarize the selected documents" },
  { id: "quiz", label: "Make a quiz", icon: Lightbulb, prompt: "Create a short quiz from my sources" },
  { id: "compare", label: "Compare", icon: Layers3, prompt: "Compare the key ideas across my sources" },
  { id: "explain", label: "Explain simply", icon: Sparkles, prompt: "Explain a key concept in simple terms" },
];

function cosineSimilarity(a, b) {
  let dot = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; }
  return dot / (Math.sqrt(aa * bb) || 1);
}

export default function App() {
  const [session, setSession] = useState(null);
  const [docs, setDocs] = useState([]);
  const [history, setHistory] = useState([]);
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState("");
  const [mode, setMode] = useState("answer");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");
  const [authOpen, setAuthOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authNotice, setAuthNotice] = useState("");
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [selected, setSelected] = useState([]);
  const [conversationId, setConversationId] = useState(null);
  const [activeSource, setActiveSource] = useState(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [copied, setCopied] = useState(false);
  const [workflow, setWorkflow] = useState(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [chatSearch, setChatSearch] = useState("");
  const [listening, setListening] = useState(false);
  const fileInput = useRef(null);
  const recognitionRef = useRef(null);
  const endRef = useRef(null);
  const signedIn = Boolean(session?.user?.id);
  const visibleChats = history.filter(chat => (chat.title || "Research chat").toLowerCase().includes(chatSearch.trim().toLowerCase()));

  useEffect(() => () => recognitionRef.current?.stop(), []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const authCode = params.get("error_code");
    if (!authCode) return;
    setAuthOpen(true);
    setAuthNotice(authCode === "otp_expired" ? "That sign-in link expired or was already used. Enter your email to request a fresh link." : params.get("error_description") || "Sign-in could not be completed. Please request a new link.");
    window.history.replaceState({}, document.title, `${window.location.pathname}${window.location.search}`);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (next) { setAuthOpen(false); setAuthNotice(""); }
      if (!next) { setDocs([]); setHistory([]); setSelected([]); setMessages([]); setConversationId(null); }
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!signedIn || !supabase) return;
    let alive = true;
    (async () => {
      const [{ data: documents }, { data: chats }] = await Promise.all([
        supabase.from("documents").select("id,title,page_count").order("created_at", { ascending: false }).limit(50),
        supabase.from("conversations").select("id,title,updated_at").order("updated_at", { ascending: false }).limit(8),
      ]);
      if (!alive) return;
      setDocs((documents || []).map((d) => ({ id: d.id, title: d.title, pageCount: d.page_count })));
      setHistory((chats || []).map((c) => ({ id: c.id, title: c.title })));
      if (!conversationId && chats?.length) setConversationId(chats[0].id);
    })();
    return () => { alive = false; };
  }, [signedIn]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, busy]);

  useEffect(() => {
    function handleShortcut(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); newChat(); }
      if (event.key === "Escape") { setHelpOpen(false); setAuthOpen(false); setWorkflow(null); setActiveSource(null); }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  useEffect(() => {
    if (!signedIn || !conversationId || !supabase) return;
    supabase.from("messages").select("role,content,sources").eq("conversation_id", conversationId).order("created_at", { ascending: true }).limit(60)
      .then(({ data }) => { if (data) setMessages(data.map((m) => ({ role: m.role, content: m.content, sources: m.sources || [] }))); });
  }, [signedIn, conversationId]);

  async function parsePdf(file) {
    if (file.size > 20 * 1024 * 1024) throw new Error("PDF must be smaller than 20 MB.");
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker;
    const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    if (pdf.numPages > 250) throw new Error("This demo supports up to 250 pages per PDF.");
    const chunks = [];
    let worker = null;
    let activePage = 0;
    let scannedPages = 0;
    try {
      for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
        setUploadStatus(`Reading page ${pageNo} of ${pdf.numPages}…`);
        const page = await pdf.getPage(pageNo);
        const content = await page.getTextContent();
        let text = content.items.map(item => item.str || "").join(" ").replace(/\s+/g, " ").trim();

        // Scanned pages have no useful text layer. Render only those pages and OCR them.
        const usefulTextCharacters = (text.match(/[A-Za-z0-9]/g) || []).length;
        if (usefulTextCharacters < 30) {
          scannedPages += 1;
          if (scannedPages > 80) throw new Error("This PDF has more than 80 scanned pages. Split it into smaller PDFs and try again.");
          if (!worker) {
            setUploadStatus("Preparing OCR (the first setup may take a minute)…");
            try {
              const { createWorker } = await import("tesseract.js");
              worker = await createWorker("eng", 1, {
                logger: progress => {
                  if (progress.status === "recognizing text") {
                    setUploadStatus(`OCR on page ${activePage} of ${pdf.numPages}: ${Math.round((progress.progress || 0) * 100)}%`);
                  }
                },
              });
            } catch (error) {
              throw new Error("Could not load the OCR engine. Check your internet connection, then retry the PDF.");
            }
          }
          activePage = pageNo;
          setUploadStatus(`OCR on page ${pageNo} of ${pdf.numPages}…`);
          const viewport = page.getViewport({ scale: 1.7 });
          const canvas = document.createElement("canvas");
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          const context = canvas.getContext("2d");
          if (!context) throw new Error("Could not create a canvas for OCR.");
          await page.render({ canvas, canvasContext: context, viewport }).promise;
          const recognition = await worker.recognize(canvas);
          text = (recognition.data.text || "").replace(/\s+/g, " ").trim();
          canvas.width = 0;
          canvas.height = 0;
        }

        if (!text) continue;
        const size = 850, overlap = 110;
        for (let start = 0; start < text.length; start += size - overlap) {
          const part = text.slice(start, start + size).trim();
          if (part.length > 40) chunks.push({ text: part, page: pageNo, title: file.name });
          if (chunks.length > 250) throw new Error("This PDF creates too many text sections (limit 250). Try a shorter or smaller PDF.");
        }
      }
    } finally {
      if (worker) await worker.terminate();
      await pdf.destroy();
    }
    if (!chunks.length) throw new Error("No readable text was found, even after OCR. Try a clearer scan or run OCR in your document-processing notebook.");
    return chunks;
  }

  async function addFiles(files) {
    const pdfs = Array.from(files).filter(f => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf"));
    if (!pdfs.length) { setError("Choose a PDF file to add as a source."); return; }
    if (docs.length + pdfs.length > 50) { setError(`RAGzilla supports up to 50 documents at a time. ${Math.max(0, 50 - docs.length)} more can be added.`); return; }
    setError(""); setUploading(true); setUploadStatus("Starting PDF processing…");
    try {
      for (const file of pdfs) {
        const chunks = await parsePdf(file);
        const response = await fetch("/api/ingest", { method: "POST", headers: { "Content-Type": "application/json", ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) }, body: JSON.stringify({ title: file.name, chunks }) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "PDF processing failed.");
        const newDoc = result.mode === "guest" ? { id: `guest-${crypto.randomUUID()}`, title: result.document.title, pageCount: Math.max(...chunks.map(c => c.page)), chunks: result.document.chunks } : result.document;
        setDocs(prev => [newDoc, ...prev]);
        setSelected(prev => [...prev, newDoc.id]);
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Could not process this PDF."); }
    finally { setUploading(false); setUploadStatus(""); }
  }

  function onFileChange(e) { if (e.target.files) void addFiles(e.target.files); e.target.value = ""; }
  function onDrop(e) { e.preventDefault(); setDragging(false); void addFiles(e.dataTransfer.files); }

  function toggleVoiceInput() {
    if (recognitionRef.current) { recognitionRef.current.stop(); return; }
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) { setError("Voice input is not supported in this browser. Try Chrome or Edge."); return; }
    const recognition = new SpeechRecognition();
    recognition.lang = navigator.language || "en-US";
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.onresult = event => {
      const transcript = Array.from(event.results).map(result => result[0]?.transcript || "").join("").trim();
      if (transcript) setQuestion(transcript);
    };
    recognition.onerror = event => { if (event.error !== "aborted" && event.error !== "no-speech") setError("Voice input could not start. Check microphone access and try again."); };
    recognition.onend = () => { recognitionRef.current = null; setListening(false); };
    recognitionRef.current = recognition;
    setListening(true);
    try { recognition.start(); } catch { recognitionRef.current = null; setListening(false); setError("Voice input could not start. Try again."); }
  }

  async function submit(value = question, selectedMode = mode) {
    const text = value.trim();
    if (!text || busy) return;
    if (!docs.length) { setError("Add a PDF source first."); return; }
    setError(""); setQuestion(""); setMessages(prev => [...prev, { role: "user", content: text }]); setBusy(true);
    try {
      const chosen = docs.filter(d => !selected.length || selected.includes(d.id));
      const headers = { "Content-Type": "application/json", ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) };
      const allGuestChunks = chosen.flatMap(d => d.chunks || []).filter(c => Array.isArray(c.embedding) && c.embedding.length === 384);
      let guestChunks = [];
      if (allGuestChunks.length) {
        const embedResponse = await fetch("/api/embed", { method: "POST", headers, body: JSON.stringify({ text }) });
        const embedResult = await embedResponse.json();
        if (!embedResponse.ok) throw new Error(embedResult.error || "Could not search the guest sources.");
        guestChunks = allGuestChunks.map(chunk => ({ chunk, score: cosineSimilarity(embedResult.embedding, chunk.embedding) }))
          .sort((a, b) => b.score - a.score).slice(0, 18).map(result => result.chunk);
      }
      const response = await fetch("/api/chat", { method: "POST", headers, body: JSON.stringify({ question: text, mode: selectedMode, documentIds: chosen.filter(d => !d.id.startsWith("guest-")).map(d => d.id), guestChunks, conversationId }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not get an answer.");
      if (result.conversationId) setConversationId(result.conversationId);
      setMessages(prev => [...prev, { role: "assistant", content: result.answer, sources: result.sources || [] }]);
      if (signedIn && supabase) {
        const { data } = await supabase.from("conversations").select("id,title").order("updated_at", { ascending: false }).limit(8);
        if (data) setHistory(data);
      }
    } catch (e) { const message = e instanceof Error ? e.message : "Something went wrong."; setError(message); setMessages(prev => [...prev, { role: "assistant", content: `I couldn't complete that request. ${message}` }]); }
    finally { setBusy(false); }
  }

  async function signIn(e) {
    e.preventDefault(); setAuthNotice("");
    if (!supabase) { setAuthNotice("Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local first."); return; }
    setAuthLoading(true);
    try {
      const { error: signError } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true, emailRedirectTo: window.location.origin } });
      if (signError) throw signError;
      setAuthNotice(`Sign-in link sent to ${email.trim()}. Open it in this browser to finish signing in.`);
    } catch (signError) { setAuthNotice(signError instanceof Error ? signError.message : "Could not send a sign-in link. Please try again."); }
    finally { setAuthLoading(false); }
  }

  async function deleteDoc(doc) {
    if (!window.confirm(`Remove “${doc.title}” from your sources?`)) return;
    setError("");
    if (signedIn && supabase && !doc.id.startsWith("guest-")) {
      const { error: deleteError } = await supabase.from("documents").delete().eq("id", doc.id);
      if (deleteError) { setError(`Could not remove ${doc.title}: ${deleteError.message}`); return; }
    }
    setDocs(prev => prev.filter(item => item.id !== doc.id));
    setSelected(prev => prev.filter(id => id !== doc.id));
    if (activeSource?.title === doc.title) setActiveSource(null);
  }

  function newChat() { setConversationId(null); setMessages([]); setError(""); }
  function toggleDoc(id) { setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]); }
  async function copy(text) { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1400); }

  return <div className="app-shell" onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={e => { if (e.target === e.currentTarget) setDragging(false); }} onDrop={onDrop}>
    <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
      <div className="brand-row"><div className="brand-mark"><img className="claw-mark-image" src="/claw-mark.png" alt=""/></div><span>RAGzilla</span><button className="icon-btn collapse-btn" title="Close menu" onClick={() => setMobileNav(false)}><PanelLeftClose size={17}/></button></div>
      <button className="new-chat" onClick={newChat}><Plus size={17}/> New research chat <span>⌘ K</span></button>
      <div className="side-label">WORKSPACE</div>
      <div className="workspace-card"><div className="workspace-avatar">R</div><div><b>My workspace</b><small>{signedIn ? "Synced to your account" : "Guest · this session only"}</small></div><ChevronDown size={15}/></div>
      <div className="side-label source-label">YOUR SOURCES <button className="tiny-icon" title="Add PDF" onClick={() => fileInput.current?.click()}><Plus size={15}/></button></div>
      <div className="source-list">
        {docs.length === 0 && <div className="empty-sources"><Files size={22}/><p>Your sources will show up here.</p><button onClick={() => fileInput.current?.click()}>Add a PDF</button></div>}
        {docs.map(doc => <div key={doc.id} className={`source-item ${selected.includes(doc.id) ? "source-selected" : ""}`}><button className="source-toggle" onClick={() => toggleDoc(doc.id)} title="Toggle source for this chat"><span className="pdf-icon"><FileText size={15}/></span><span className="source-name">{doc.title}<small>{doc.pageCount} pages</small></span>{selected.includes(doc.id) && <Check size={14} className="source-check"/>}</button><button className="source-delete" onClick={() => void deleteDoc(doc)} title={`Remove ${doc.title}`} aria-label={`Remove ${doc.title}`}><Trash2 size={14}/></button></div>)}
      </div>
      <div className="side-label recent-label">RECENT CHATS {signedIn && history.length > 0 && <button className="tiny-icon search-toggle" title={chatSearch ? "Close chat search" : "Search chats"} aria-label={chatSearch ? "Close chat search" : "Search chats"} onClick={() => { setChatSearch(value => value ? "" : " "); }}><Search size={14}/></button>}</div>
      {chatSearch && <input className="chat-search" type="search" value={chatSearch.trimStart()} onChange={event => setChatSearch(event.target.value)} onKeyDown={event => { if (event.key === "Escape") setChatSearch(""); }} placeholder="Search your chats…" aria-label="Search recent chats"/>}
      {signedIn && history.length > 0 ? visibleChats.length ? visibleChats.map(chat => <button key={chat.id} className={`recent-chat ${conversationId === chat.id ? "recent-active" : ""}`} onClick={() => setConversationId(chat.id)}><MessageSquareText size={15}/><span>{chat.title || "Research chat"}</span></button>) : <div className="no-recents">No chats match “{chatSearch.trim()}”.</div> : messages.length > 0 ? <button className="recent-chat" onClick={() => setConversationId(conversationId)}><MessageSquareText size={15}/><span>{messages.find(m => m.role === "user")?.content.slice(0, 30) || "Research chat"}</span></button> : <div className="no-recents">{signedIn ? "Saved conversations will appear here." : "Sign in to keep your chat history."}</div>}
      <div className="sidebar-bottom">
        <div className="privacy-note"><ShieldCheck size={15}/><span>{signedIn ? "Private to your account" : "Guest chats are not saved"}</span></div>
        {signedIn ? <button className="profile-row" onClick={() => supabase?.auth.signOut()}><div className="profile-avatar">{(session.user.email || "U").slice(0,1).toUpperCase()}</div><span><b>{session.user.email}</b><small>Signed in · click to sign out</small></span><LogOut size={15}/></button> : <button className="profile-row" onClick={() => { setAuthOpen(true); setAuthNotice(""); }}><div className="profile-avatar guest"><LogIn size={15}/></div><span><b>Sign in to save</b><small>Keep your sources and history</small></span><ArrowRight size={15}/></button>}
      </div>
    </aside>
    {mobileNav && <button className="mobile-backdrop" onClick={() => setMobileNav(false)} aria-label="Close menu"/>}

    <main className="main-area">
      <header className="topbar"><button className="icon-btn mobile-menu" onClick={() => setMobileNav(true)}><Menu size={19}/></button><div className="breadcrumb">Workspace <span>/</span> <b>{messages.length ? "Research chat" : "New notebook"}</b></div><div className="top-actions"><span className={`mode-status ${signedIn ? "is-synced" : ""}`}><span/> {signedIn ? "Synced" : "Guest mode"}</span><button className="help-btn" title="Help" aria-label="Help" onClick={() => setHelpOpen(true)}><CircleHelp size={17}/></button><button className="top-signin" onClick={() => { if (signedIn) void supabase?.auth.signOut(); else { setAuthOpen(true); setAuthNotice(""); } }}>{signedIn ? "Sign out" : "Sign in"}</button></div></header>

      <div className={`content-area ${dragging ? "drag-active" : ""}`}>
        {dragging && <div className="drop-overlay"><Upload size={30}/><b>Drop PDFs to add them as sources</b><span>Up to 50 documents · files stay private to your session or account</span></div>}
        {uploading && docs.length > 0 && <div className="upload-progress"><LoaderCircle className="spin" size={17}/><span>{uploadStatus || "Processing PDF…"}</span></div>}
        <div className="conversation-wrap">
          <div className="conversation-scroll">
            {messages.length === 0 ? <section className="welcome-screen">
              <div className="welcome-kicker"><span className="kicker-dot"/> YOUR DOCUMENTS, IN CONVERSATION</div>
              <h1>Good ideas start<br/>with a <span>good question.</span></h1>
              <p className="welcome-sub">Bring your PDFs. RAGzilla finds the right passages and gives you answers you can verify.</p>
              {docs.length === 0 ? <button className="upload-card" onClick={() => fileInput.current?.click()}><span className="upload-card-icon"><FilePlus2 size={20}/></span><span className="upload-card-copy"><b>{uploading ? (uploadStatus || "Reading your PDF…") : "Add your first source"}</b><small>PDF · selectable text or scanned pages · up to 20 MB</small></span>{uploading ? <LoaderCircle className="spin" size={18}/> : <ArrowRight size={18}/>}</button> : <div className="ready-card"><span className="ready-icon"><Check size={17}/></span><span><b>{docs.length} source{docs.length > 1 ? "s" : ""} ready</b><small>Choose a prompt below or ask anything</small></span></div>}
              <div className="feature-row"><div><Fingerprint size={16}/><span>Page citations</span></div><div><ShieldCheck size={16}/><span>Grounded answers</span></div><div><Activity size={16}/><span>{signedIn ? "Private memory" : "No guest history"}</span></div></div>
              {docs.length > 0 && <div className="starter-grid">{["Give me the key takeaways", "What should I study first?", "Compare the main ideas"].map((s,i) => <button key={s} onClick={() => { const nextMode = i === 2 ? "compare" : i === 1 ? "quiz" : "summary"; setMode(nextMode); void submit(s, nextMode); }}><Sparkles size={14}/>{s}<ArrowRight size={14}/></button>)}</div>}
            </section> : <div className="message-list">{messages.map((message, i) => <article key={i} className={`message ${message.role}`}>
              {message.role === "assistant" ? <div className="assistant-avatar"><img className="claw-mark-image assistant-claw" src="/claw-mark.png" alt=""/></div> : <div className="user-avatar">{signedIn ? (session.user.email || "U").slice(0,1).toUpperCase() : "Y"}</div>}
              <div className="message-body"><div className="message-heading">{message.role === "assistant" ? "RAGzilla" : "You"}<span>{message.role === "assistant" ? "· grounded response" : ""}</span></div><div className="message-text">{message.content.split(/(\[\d+\])/g).map((part,j) => /^\[\d+\]$/.test(part) ? <button key={j} className="cite-inline" onClick={() => setActiveSource(message.sources?.find(s => s.index === Number(part.slice(1,-1))) || null)}>{part}</button> : <span key={j}>{part}</span>)}</div>
                {message.role === "assistant" && <div className="message-tools"><button onClick={() => void copy(message.content)}>{copied ? <Check size={14}/> : <ArrowDownToLine size={14}/>} {copied ? "Copied" : "Copy answer"}</button>{message.sources?.length ? <span><ShieldCheck size={13}/> {message.sources.length} sources</span> : null}</div>}
                {message.role === "assistant" && message.sources?.length ? <div className="citation-list"><div className="citation-title">SOURCES <span>{message.sources.length}</span></div>{message.sources.map(source => <button key={source.index} className="citation-card" onClick={() => setActiveSource(source)}><span className="citation-number">{source.index}</span><span className="citation-copy"><b>{source.title}</b><small>Page {source.page} · “{source.excerpt.slice(0,100)}{source.excerpt.length>100?"…":""}”</small></span><ArrowRight size={14}/></button>)}</div> : null}
              </div>
            </article>)}{busy && <div className="thinking-row"><div className="assistant-avatar"><img className="claw-mark-image assistant-claw" src="/claw-mark.png" alt=""/></div><span className="thinking-dots"><i/><i/><i/></span><span>Finding the best passages…</span></div>}<div ref={endRef}/></div>}
          </div>

          {activeSource && <div className="source-peek"><div className="source-peek-top"><div><span className="eyebrow">SOURCE · PAGE {activeSource.page}</span><b>{activeSource.title}</b></div><button className="icon-btn" onClick={() => setActiveSource(null)}><X size={16}/></button></div><p>{activeSource.excerpt}</p></div>}
          <div className="composer-area"><div className="workflow-shortcuts"><span>DOCUMENT WORKFLOWS</span><button onClick={() => setWorkflow("checklist")}><Sparkles size={13}/><Check size={15}/> Smart checklist</button><button onClick={() => setWorkflow("compliance")}><Sparkles size={13}/><ShieldCheck size={15}/> Gap review</button><button onClick={() => setWorkflow("action_plan")}><Sparkles size={13}/><ArrowRight size={15}/> Action plan</button></div><div className="mode-chips">{modes.map(m => { const Icon = m.icon; const runsPrompt = ["summary", "quiz", "compare", "explain"].includes(m.id); return <button key={m.id} className={mode === m.id ? "mode-chip active" : "mode-chip"} disabled={busy} onClick={() => { setMode(m.id); if (runsPrompt) void submit(m.prompt, m.id); }}><Icon size={14}/>{m.label}</button>; })}<button className="mode-chip upload-chip" onClick={() => fileInput.current?.click()}><Plus size={14}/> Add source</button></div>
            <form className="composer" onSubmit={e => { e.preventDefault(); void submit(); }}><div className="composer-input-row"><button className="composer-icon-btn" type="button" onClick={() => fileInput.current?.click()} title="Add PDF sources" aria-label="Add PDF sources"><Plus size={19}/></button><textarea value={question} onChange={e => setQuestion(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void submit(); } }} placeholder={modes.find(m => m.id === mode)?.prompt} rows={1}/><button className={`composer-icon-btn ${listening ? "is-listening" : ""}`} type="button" onClick={toggleVoiceInput} title={listening ? "Stop voice input" : "Dictate question"} aria-label={listening ? "Stop voice input" : "Dictate question"}>{listening ? <MicOff size={18}/> : <Mic size={18}/>}</button></div><div className="composer-footer"><span>{listening ? "Listening…" : "Answers cite your selected sources"}</span><button className="send-btn" type="submit" disabled={busy || !question.trim()} aria-label="Send question">{busy ? <LoaderCircle className="spin" size={17}/> : <Send size={16}/>}</button></div></form>
            <div className="composer-disclaimer">RAGzilla can make mistakes. Open a citation to check the original passage.</div>
          </div>
        </div>
      </div>
      {error && <div className="toast-error"><X size={16}/>{error}<button onClick={() => setError("")}><X size={14}/></button></div>}
    </main>
    <input ref={fileInput} type="file" accept="application/pdf,.pdf" multiple hidden onChange={onFileChange}/>

    {workflow && <WorkflowDialog kind={workflow} docs={docs} selected={selected} session={session} signedIn={signedIn} supabaseClient={supabase} onClose={() => setWorkflow(null)}/>}

    {helpOpen && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setHelpOpen(false); }}><section className="auth-modal help-modal" role="dialog" aria-modal="true" aria-labelledby="help-title"><button className="modal-close" aria-label="Close help" onClick={() => setHelpOpen(false)}><X size={17}/></button><div className="modal-mark"><img className="claw-mark-image modal-claw" src="/claw-mark.png" alt=""/></div><div className="welcome-kicker">QUICK GUIDE</div><h2 id="help-title">Research with your PDFs.</h2><p>Add a source, select which documents to search, then choose a prompt or ask your own question. Answers include page citations you can open to check the original passage.</p><div className="help-steps"><div><b>1</b><span><strong>Add a PDF</strong><small>Drop a file anywhere or use Add source. Scanned pages are read with OCR.</small></span></div><div><b>2</b><span><strong>Choose a workflow</strong><small>Ask, summarize, compare, make a quiz, or build a checklist and action plan.</small></span></div><div><b>3</b><span><strong>Verify the answer</strong><small>Open any citation to see the source page and matching excerpt.</small></span></div></div><div className="modal-foot"><CircleHelp size={14}/> Press Ctrl/⌘ K to start a fresh chat · Esc to close</div></section></div>}

    {authOpen && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !authLoading) setAuthOpen(false); }}><div className="auth-modal"><button className="modal-close" onClick={() => !authLoading && setAuthOpen(false)}><X size={17}/></button><div className="modal-mark"><img className="claw-mark-image modal-claw" src="/claw-mark.png" alt=""/></div><div className="welcome-kicker">YOUR PRIVATE RESEARCH SPACE</div><h2>Keep your work<br/>in one place.</h2><p>Sign in to save sources and conversations. Guest mode stays temporary and browser-only.</p><form onSubmit={signIn}><label htmlFor="email">Email address</label><input id="email" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com"/><button className="primary-btn" type="submit" disabled={authLoading}>{authLoading ? <LoaderCircle className="spin" size={16}/> : null}{authLoading ? "Sending link…" : "Email me a sign-in link"} {!authLoading && <ArrowRight size={16}/>}</button></form>{authNotice && <div className="auth-notice">{authNotice}</div>}<div className="modal-foot"><ShieldCheck size={14}/> Your documents are private to your account</div></div></div>}
    {!supabaseReady && <div className="setup-banner"><CircleHelp size={14}/> Add Supabase keys in <code>.env.local</code> to enable sign-in. Guest mode remains available.</div>}
  </div>;
}

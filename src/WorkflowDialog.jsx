import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarDays, CheckCircle2, ClipboardCheck, FileSearch, ListChecks, LoaderCircle, X } from "lucide-react";

const headings = {
  checklist: ["Smart checklist", "Turn your document into a review you can complete."],
  compliance: ["Gap review", "Compare your document with requirements you provide."],
  action_plan: ["Action plan", "Turn document findings into prioritized next steps."],
};
const selectedStatus = { complete: "Evidence found", partial: "Partly supported", missing: "Not found in excerpts", unclear: "Needs review" };
const pillClass = (value) => String(value || "").toLowerCase().replaceAll(" ", "-");

export default function WorkflowDialog({ kind, docs, selected, session, signedIn, supabaseClient, onClose }) {
  const [criteria, setCriteria] = useState("");
  const [context, setContext] = useState("");
  const [result, setResult] = useState(null);
  const [sources, setSources] = useState([]);
  const [answers, setAnswers] = useState({});
  const [other, setOther] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showSources, setShowSources] = useState(false);
  const [expandedSource, setExpandedSource] = useState(null);
  const [savedRuns, setSavedRuns] = useState([]);
  const [title, subtitle] = headings[kind];
  useEffect(() => {
    if (!signedIn || !supabaseClient) return;
    supabaseClient.from("analysis_runs").select("id,title,result,sources,created_at").eq("kind", kind).order("created_at", { ascending: false }).limit(5)
      .then(({ data }) => { if (data) setSavedRuns(data); });
  }, [signedIn, supabaseClient, kind]);
  const chosen = useMemo(() => docs.filter(d => !selected.length || selected.includes(d.id)), [docs, selected]);
  const checklistStats = useMemo(() => {
    const items = result?.items || [];
    const scored = items.filter((_, i) => ["Yes", "Partially", "No"].includes(answers[i]));
    const points = scored.reduce((sum, item) => {
      const answer = answers[items.indexOf(item)];
      return sum + (answer === "Yes" ? 1 : answer === "Partially" ? 0.5 : 0);
    }, 0);
    return { total: items.length, complete: Object.keys(answers).filter(k => answers[k]).length, completion: items.length ? Math.round(Object.keys(answers).filter(k => answers[k]).length / items.length * 100) : 0, score: scored.length ? Math.round(points / scored.length * 100) : 0 };
  }, [result, answers]);

  async function generate(e) {
    e.preventDefault();
    if (!chosen.length) { setError("Add a PDF and select it in Your Sources first."); return; }
    setLoading(true); setError(""); setResult(null); setAnswers({}); setOther({});
    try {
      const guestChunks = chosen.filter(d => d.id.startsWith("guest-")).flatMap(d => d.chunks || []).map(c => ({ title: c.title || d.title, page: c.page, text: c.text }));
      const documentIds = chosen.filter(d => !d.id.startsWith("guest-")).map(d => d.id);
      const response = await fetch("/api/analyze", { method: "POST", headers: { "Content-Type": "application/json", ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) }, body: JSON.stringify({ kind, documentIds, guestChunks, criteria, context }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Analysis could not be completed.");
      setResult(data.result); setSources(data.sources || []);
    } catch (e) { setError(e instanceof Error ? e.message : "Analysis could not be completed."); }
    finally { setLoading(false); }
  }

  function citations(ids = []) {
    if (!ids?.length) return <small className="wf-no-cite">No direct excerpt citation returned; verify against the document.</small>;
    return <div className="wf-cites">{ids.map(id => <button type="button" key={id} onClick={() => { setShowSources(true); setExpandedSource(id); }}>Source {id}</button>)}</div>;
  }

  return <div className="wf-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="wf-dialog" role="dialog" aria-modal="true" aria-labelledby="wf-title">
      <header className="wf-head"><div className="wf-title-icon">{kind === "checklist" ? <ListChecks/> : kind === "compliance" ? <FileSearch/> : <ClipboardCheck/>}</div><div><h2 id="wf-title">{title}</h2><p>{subtitle}</p></div><button className="modal-close" onClick={onClose} aria-label="Close"><X size={18}/></button></header>
      {!result && <form className="wf-form" onSubmit={generate}>
        {kind === "compliance" && <label>Requirements or standard<textarea required minLength={20} value={criteria} onChange={e => setCriteria(e.target.value)} placeholder="Paste the requirements you want checked, for example: report must include sample date, test method, results, and responsible lab."/></label>}
        {kind === "action_plan" && <label>Optional focus<textarea value={context} onChange={e => setContext(e.target.value)} placeholder="Which findings should the plan focus on? Leave blank to use the document."/></label>}
        <div className="wf-scope"><b>{chosen.length} selected source{chosen.length === 1 ? "" : "s"}</b><span>{signedIn ? "This analysis will be saved to your account." : "Guest analyses stay in this session and are not saved."}</span></div>
        {error && <div className="wf-error"><AlertTriangle size={16}/>{error}</div>}
        <button className="primary-btn wf-generate" disabled={loading}>{loading ? <><LoaderCircle className="spin" size={17}/> Reading sources and generating…</> : <>Generate {kind === "checklist" ? "checklist" : kind === "compliance" ? "gap review" : "action plan"}</>}</button>
      </form>}

      {!result && signedIn && savedRuns.length > 0 && <div className="wf-saved-runs"><b>Recent saved {kind === "checklist" ? "checklists" : kind === "compliance" ? "gap reviews" : "action plans"}</b>{savedRuns.map(run => <button key={run.id} onClick={() => { setResult(run.result); setSources(run.sources || []); setAnswers({}); }}>{run.title}<span>{new Date(run.created_at).toLocaleDateString()}</span></button>)}</div>}

      {result && <div className="wf-results">
        <div className="wf-result-title"><span className="eyebrow">DOCUMENT ANALYSIS</span><h3>{result.title}</h3><p>{result.intro || result.summary}</p></div>
        {kind === "checklist" && <>
          <div className="wf-score-row"><div><b>{checklistStats.completion}%</b><span>completed</span></div><div><b>{checklistStats.score}%</b><span>answer score</span></div><div className="wf-progress"><i style={{ width: `${checklistStats.completion}%` }}/></div></div>
          <p className="wf-note">Answer score: Yes = 1, Partially = ½, No = 0; Not applicable and Other are excluded from the score. This is a self-review score, not an official determination.</p>
          <div className="wf-items">{(result.items || []).map((item, i) => <article className="wf-card" key={i}><div className="wf-card-heading"><b>{i + 1}. {item.question}</b><span className={`wf-pill ${pillClass(selectedStatus[item.evidenceStatus])}`}>{selectedStatus[item.evidenceStatus] || "Review"}</span></div><p>{item.evidenceSummary}</p>{citations(item.evidenceIds)}<div className="wf-options">{["Yes", "Partially", "No", "Not applicable", "Other"].map(option => <label key={option}><input type="radio" name={`check-${i}`} checked={answers[i] === option} onChange={() => setAnswers(v => ({ ...v, [i]: option }))}/>{option}</label>)}</div>{answers[i] === "Other" && <input className="wf-other" value={other[i] || ""} onChange={e => setOther(v => ({ ...v, [i]: e.target.value }))} placeholder="Write your answer"/>}</article>)}</div>
          <div className="wf-missing"><b><AlertTriangle size={16}/> Information to follow up</b><ul>{(result.items || []).filter((item, i) => ["missing", "unclear", "partial"].includes(item.evidenceStatus) || ["No", "Partially"].includes(answers[i])).map((item, i) => <li key={i}>{item.question} <span>({item.evidenceStatus === "missing" ? "not found in excerpts" : item.evidenceStatus})</span></li>)}</ul></div>
        </>}
        {kind === "compliance" && <>
          <div className="wf-risk-banner"><span className={`wf-risk ${pillClass(result.overallRisk)}`}>{result.overallRisk} overall risk</span><span>{result.summary}</span></div>
          <div className="wf-items">{(result.requirements || []).map((item, i) => <article className="wf-card" key={i}><div className="wf-card-heading"><b>{item.requirement}</b><span className={`wf-pill ${pillClass(item.status)}`}>{item.status}</span></div><p><strong>Evidence:</strong> {item.evidenceSummary}</p><p><strong>Suggested improvement:</strong> {item.suggestion}</p><span className={`wf-risk ${pillClass(item.risk)}`}>{item.risk} risk</span>{citations(item.evidenceIds)}</article>)}</div>
          <p className="wf-note">Evidence-based screening against the requirements you entered. Missing evidence in the selected excerpts does not prove real-world noncompliance and is not a certification.</p>
        </>}
        {kind === "action_plan" && <div className="wf-items">{(result.actions || []).map((item, i) => { const due = new Date(); due.setDate(due.getDate() + Number(item.suggestedDays || 7)); return <article className="wf-card wf-action" key={i}><div className="wf-card-heading"><b>{i + 1}. {item.issue}</b><span className={`wf-pill ${pillClass(item.priority)}`}>{item.priority} priority</span></div><p><strong>Next step:</strong> {item.action}</p><div className="wf-action-meta"><span><ClipboardCheck size={15}/> Suggested owner: {item.responsibleRole}</span><span><CalendarDays size={15}/> Suggested: {item.suggestedDays} days · {due.toLocaleDateString()}</span></div><p>{item.reason}</p>{citations(item.evidenceIds)}</article>; })}<p className="wf-note">Owners and timeframes are AI suggestions. Confirm them with your team before treating them as assigned tasks or deadlines.</p></div>}
        <button className="wf-source-toggle" onClick={() => setShowSources(v => !v)}><FileSearch size={16}/>{showSources ? "Hide" : "Show"} analyzed excerpts ({sources.length})</button>
        {showSources && <div className="wf-source-list">{sources.map(source => <article key={source.id} className={expandedSource === source.id ? "expanded" : ""}><button onClick={() => setExpandedSource(expandedSource === source.id ? null : source.id)}><b>{source.id} · {source.title}</b><span>Page {source.page}</span></button>{(expandedSource === source.id || !expandedSource) && <p>{source.excerpt}</p>}</article>)}</div>}
        <div className="wf-bottom"><span>{signedIn ? <><CheckCircle2 size={15}/> Saved to your account</> : "Guest result is temporary"}</span><button className="primary-btn" onClick={() => { setResult(null); setSources([]); }}>New analysis</button></div>
      </div>}
    </section>
  </div>;
}

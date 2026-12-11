"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";

type Message = { role: "user" | "assistant"; content: string; actions?: Array<{ tool: string; result: unknown }> };
const tasks = [
  "Inspect the whole system and report problems you can fix.",
  "Find out why my broker feed is not sending quotes.",
  "Check database health and repair missing Kelnix tables if needed.",
  "Check stale connectors and explain how to restore them.",
];

export default function AssistantPage() {
  const [messages, setMessages] = useState<Message[]>([{ role: "assistant", content: "I’m the Kelnix System Agent, powered by Gemini. Give me an outcome, not just a question. I can inspect system health, investigate broker feeds and market data, and run approved repairs. I verify repairs after running them. My current automatic repair permission is limited to safe, non-destructive PostgreSQL schema repair when enabled by the administrator." }]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(event?: FormEvent, preset?: string) {
    event?.preventDefault();
    const message = (preset ?? input).trim();
    if (!message || busy) return;
    const history = messages.slice(-8).map((item) => ({ role: item.role === "assistant" ? "model" : "user", content: item.content }));
    setMessages((current) => [...current, { role: "user", content: message }]);
    setInput(""); setError(""); setBusy(true);
    try {
      const response = await fetch("/api/assistant/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message, history }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Agent request failed.");
      setMessages((current) => [...current, { role: "assistant", content: data.answer, actions: data.actions ?? [] }]);
    } catch (err) { setError(err instanceof Error ? err.message : "Agent request failed."); }
    finally { setBusy(false); }
  }

  return <main className="control-shell">
    <nav className="control-nav"><Link href="/" className="control-brand"><span className="brand-mark">K</span> KELNIX <span>MARKET INTELLIGENCE</span></Link>
      <div className="control-links"><Link href="/">Overview</Link><Link href="/connectors">Broker connections</Link><Link href="/bridge">Quote monitor</Link><Link href="/connectors/health">Connection health</Link><Link href="/setup">Setup wizard</Link></div>
    </nav>
    <header className="control-hero"><div><p className="control-kicker">GEMINI-POWERED / SYSTEM AGENT</p><h1>Kelnix System Agent</h1>
      <p>Tell the agent what you want fixed. It investigates the system, calls approved tools, performs safe repairs where enabled, and checks the result.</p></div>
      <div className="control-summary"><strong>AI</strong><span>Gemini agent</span><small>Tool calling enabled</small></div>
    </header>
    <section className="control-callout"><strong>Controlled permissions</strong><span>The agent can inspect system and broker-feed health. Its first automatic repair is an idempotent PostgreSQL schema repair. It cannot run arbitrary code, access secrets, or place trades. Other fixes are diagnosed and presented as actionable plans until a dedicated safe repair tool exists.</span></section>
    <section className="assistant-layout connector-detail">
      <div className="assistant-heading"><div><p className="control-kicker">KELNIX AUTONOMOUS DIAGNOSTICS</p><h2>Give the agent a task</h2></div><span className="connector-state available">GEMINI TOOL USE</span></div>
      <div className="assistant-suggestions">{tasks.map((item) => <button key={item} type="button" disabled={busy} onClick={() => void send(undefined, item)}>{item}</button>)}</div>
      <div className="assistant-messages" aria-live="polite">{messages.map((message, index) => <article className={message.role === "user" ? "assistant-message user" : "assistant-message"} key={index}>
        <small>{message.role === "user" ? "YOU" : "KELNIX SYSTEM AGENT"}</small><p>{message.content}</p>
        {message.actions?.map((action, i) => <details className="agent-action" key={i}><summary>Tool executed: {action.tool}</summary><pre>{JSON.stringify(action.result, null, 2)}</pre></details>)}
      </article>)}
        {busy && <article className="assistant-message"><small>KELNIX SYSTEM AGENT</small><p>Investigating and selecting the appropriate tools…</p></article>}</div>
      {error && <p className="assistant-error" role="alert">{error}</p>}
      {error.includes("Gemini is not configured") && <p className="assistant-help">Add <code>GEMINI_API_KEY</code> to the server-side <code>.env.local</code> file. Set <code>GEMINI_MODEL=gemini-2.5-flash</code> if desired. To enable the first safe database repair, set <code>ASSISTANT_REPAIR_ENABLED=true</code>. Never paste API keys into this chat. See the <Link href="/install">installation guide</Link>.</p>}
      <form className="assistant-composer" onSubmit={(event) => void send(event)}><textarea aria-label="Give the Kelnix system agent a task" value={input} onChange={(event) => setInput(event.target.value)} placeholder="Example: investigate why my MT5 quotes are stale and fix what you safely can…" maxLength={3000} rows={3}/><button type="submit" disabled={busy || !input.trim()}>{busy ? "Agent working…" : "Run task"}</button></form>
      <p className="assistant-footnote">Do not share passwords, API keys or account secrets. Requests and selected diagnostic data are sent to Google's Gemini API. The agent only performs the explicitly allowlisted repairs enabled on this server.</p>
    </section>
  </main>;
}

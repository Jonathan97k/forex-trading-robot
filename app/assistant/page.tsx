"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";

type Message = { role: "user" | "assistant"; content: string };
const suggestions = ["Which brokers currently have fresh quotes?","Explain any cross-broker bid/ask differences.","Help me diagnose a broker feed that is not updating.","What should I verify before trusting a price comparison?"];

export default function AssistantPage() {
  const [messages, setMessages] = useState<Message[]>([{ role: "assistant", content: "Hello. I’m the Kelnix Market Assistant. I can inspect incoming broker quotes, explain feed health and spreads, compare observations, and guide connector setup. I’m read-only and cannot place trades or change account settings." }]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(event?: FormEvent, preset?: string) {
    event?.preventDefault();
    const message = (preset ?? input).trim();
    if (!message || busy) return;
    const history = messages.slice(-8);
    setMessages([...messages, { role: "user", content: message }]);
    setInput(""); setError(""); setBusy(true);
    try {
      const response = await fetch("/api/assistant/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message, history }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Assistant request failed.");
      setMessages((current) => [...current, { role: "assistant", content: data.answer }]);
    } catch (err) { setError(err instanceof Error ? err.message : "Assistant request failed."); }
    finally { setBusy(false); }
  }

  return <main className="control-shell">
    <nav className="control-nav"><Link href="/" className="control-brand"><span className="brand-mark">K</span> KELNIX <span>MARKET INTELLIGENCE</span></Link>
      <div className="control-links"><Link href="/">Overview</Link><Link href="/connectors">Broker connections</Link><Link href="/bridge">Quote monitor</Link><Link href="/connectors/health">Connection health</Link><Link href="/setup">Setup wizard</Link></div>
    </nav>
    <header className="control-hero"><div><p className="control-kicker">BUILT-IN INTELLIGENCE / READ-ONLY</p><h1>Market assistant</h1>
      <p>Ask about broker connections, quote freshness, spreads, cross-broker observations and platform setup. Each request includes a current quote snapshot.</p></div>
      <div className="control-summary"><strong>AI</strong><span>In-app assistant</span><small>Model configured on server</small></div>
    </header>
    <section className="control-callout"><strong>Safety boundary</strong><span>The assistant can analyse and explain. It cannot place orders, alter broker settings, access hidden credentials, or claim a price gap is executable arbitrage.</span></section>
    <section className="assistant-layout connector-detail">
      <div className="assistant-heading"><div><p className="control-kicker">KELNIX COPILOT</p><h2>Ask the market assistant</h2></div><span className="connector-state available">READ-ONLY MODE</span></div>
      <div className="assistant-suggestions">{suggestions.map((item) => <button key={item} type="button" disabled={busy} onClick={() => void send(undefined, item)}>{item}</button>)}</div>
      <div className="assistant-messages" aria-live="polite">{messages.map((message, index) => <article className={message.role === "user" ? "assistant-message user" : "assistant-message"} key={index}><small>{message.role === "user" ? "YOU" : "KELNIX ASSISTANT"}</small><p>{message.content}</p></article>)}
        {busy && <article className="assistant-message"><small>KELNIX ASSISTANT</small><p>Reviewing your request and current market snapshot…</p></article>}</div>
      {error && <p className="assistant-error" role="alert">{error}</p>}
      {error.includes("not configured") && <p className="assistant-help">Configure an OpenAI-compatible chat endpoint using <code>AI_CHAT_BASE_URL</code>, <code>AI_CHAT_MODEL</code>, and optionally <code>AI_CHAT_API_KEY</code> in server-side <code>.env.local</code>. Never paste API keys into this chat. See the <Link href="/install">installation guide</Link>.</p>}
      <form className="assistant-composer" onSubmit={(event) => void send(event)}><textarea aria-label="Message the Kelnix assistant" value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ask about broker feeds, quotes, spreads or setup…" maxLength={2000} rows={3} /><button type="submit" disabled={busy || !input.trim()}>{busy ? "Thinking…" : "Send message"}</button></form>
      <p className="assistant-footnote">Do not share passwords, API keys or account secrets. Messages are sent to the AI provider configured by the system administrator. Market observations can be delayed or indicative.</p>
    </section>
  </main>;
}

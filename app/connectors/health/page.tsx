"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Feed = {
  adapterId: string;
  broker: string;
  latestSymbol: string;
  lastQuoteAtMs: number;
  quoteCount: number;
  ageMs: number;
  status: "active" | "delayed" | "stale" | "silent";
};
type Heartbeat = {
  adapterId: string;
  broker: string;
  lastHeartbeatAtMs: number;
  ageMs: number;
  status: "connected" | "missed";
};
type HealthPayload = {
  generatedAtMs: number;
  storage: string;
  connectorCount: number;
  counts: { active: number; delayed: number; stale: number; silent: number };
  connectors: Feed[];
  heartbeats: Heartbeat[];
  interpretation: string;
};

const statusColor: Record<string, string> = {
  active: "#10b981", connected: "#10b981",
  delayed: "#eab308", stale: "#f97316", silent: "#ef4444", missed: "#ef4444",
};

export default function ConnectorHealthPage() {
  const [token, setToken] = useState("");
  const [connected, setConnected] = useState(false);
  const [data, setData] = useState<HealthPayload | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!connected || !token) return;
    let stopped = false;
    const load = async () => {
      try {
        const response = await fetch("/api/connectors/health", {
          cache: "no-store",
          headers: { Authorization: "Bearer " + token },
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Health request failed.");
        if (!stopped) { setData(payload as HealthPayload); setError(""); }
      } catch (cause) {
        if (!stopped) setError(cause instanceof Error ? cause.message : "Could not load connector health.");
      } finally {
        if (!stopped) setLoading(false);
      }
    };
    setLoading(true);
    void load();
    const timer = setInterval(() => void load(), 5000);
    return () => { stopped = true; clearInterval(timer); };
  }, [connected, token]);

  function connect() {
    if (!token.trim()) { setError("Enter the AI_AGENT_TOKEN configured on this Kelnix server."); return; }
    setError("");
    setData(null);
    setConnected(true);
  }

  return (
    <main style={{ maxWidth: 1100, margin: "0 auto", padding: "36px 24px", color: "var(--foreground, #e5e7eb)" }}>
      <nav style={{ display: "flex", justifyContent: "space-between", marginBottom: 30 }}>
        <Link href="/connectors" style={{ color: "inherit" }}>← Connector catalog</Link>
        <div style={{ display: "flex", gap: 16 }}><Link href="/bridge" style={{ color: "inherit" }}>Quote monitor →</Link><Link href="/install" style={{ color: "inherit" }}>Installation guide →</Link><Link href="/setup" style={{ color: "inherit" }}>Setup wizard →</Link></div>
      </nav>
      <header style={{ marginBottom: 24 }}>
        <p style={{ letterSpacing: ".14em", fontSize: 12, opacity: .7 }}>LIVE OPERATIONS</p>
        <h1 style={{ fontSize: 34, fontWeight: 750, margin: "8px 0" }}>Connector health</h1>
        <p style={{ opacity: .8, maxWidth: 760, lineHeight: 1.6 }}>
          Monitor quote freshness and the last heartbeat reported by each broker adapter. Status refreshes every five seconds.
        </p>
      </header>
      <section style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end", marginBottom: 22 }}>
        <label style={{ display: "grid", gap: 7, flex: "1 1 340px", maxWidth: 520, fontSize: 13 }}>
          AI_AGENT_TOKEN
          <input type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)}
            placeholder="Paste the token from your private .env.local"
            style={{ padding: "12px 14px", borderRadius: 8, border: "1px solid #475569", background: "transparent", color: "inherit" }} />
        </label>
        <button onClick={connect} style={{ padding: "12px 18px", borderRadius: 8, border: 0, cursor: "pointer", background: "#0f766e", color: "white", fontWeight: 700 }}>
          {connected ? "Reconnect" : "Connect"}
        </button>
        {connected && <button onClick={() => { setConnected(false); setData(null); setToken(""); setError(""); }}
          style={{ padding: "12px 18px", borderRadius: 8, border: "1px solid #64748b", cursor: "pointer", background: "transparent", color: "inherit" }}>Disconnect</button>}
      </section>
      {error && <p role="alert" style={{ color: "#f87171", marginBottom: 16 }}>{error}</p>}
      {loading && !data && <p style={{ opacity: .75 }}>Loading connector health…</p>}
      {data && <>
        <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(145px,1fr))", gap: 12, marginBottom: 24 }}>
          {[
            ["Active", data.counts.active], ["Delayed", data.counts.delayed],
            ["Stale", data.counts.stale], ["Silent", data.counts.silent],
          ].map(([label, value]) => <article key={String(label)} style={{ border: "1px solid #334155", borderRadius: 12, padding: 16 }}>
            <p style={{ opacity: .7, fontSize: 13 }}>{label}</p><strong style={{ fontSize: 28 }}>{value}</strong>
          </article>)}
        </section>
        <p style={{ fontSize: 13, opacity: .7, marginBottom: 12 }}>Storage: {data.storage} · {data.connectorCount} feed(s) · Updated {new Date(data.generatedAtMs).toLocaleTimeString()}</p>
        <section style={{ overflowX: "auto", border: "1px solid #334155", borderRadius: 12, marginBottom: 24 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 700 }}>
            <thead><tr style={{ textAlign: "left", background: "rgba(148,163,184,.1)" }}>
              {["Broker", "Adapter", "Last symbol", "Quotes stored", "Last quote", "Status"].map(label => <th key={label} style={{ padding: 12 }}>{label}</th>)}
            </tr></thead>
            <tbody>
              {data.connectors.map(feed => <tr key={feed.adapterId + feed.broker} style={{ borderTop: "1px solid #334155" }}>
                <td style={{ padding: 12 }}>{feed.broker}</td><td>{feed.adapterId}</td><td>{feed.latestSymbol}</td>
                <td>{feed.quoteCount.toLocaleString()}</td><td>{(feed.ageMs / 1000).toFixed(1)}s ago</td>
                <td style={{ color: statusColor[feed.status], fontWeight: 700 }}>{feed.status.toUpperCase()}</td>
              </tr>)}
              {!data.connectors.length && <tr><td colSpan={6} style={{ padding: 18, opacity: .7 }}>No quote feeds have reported yet.</td></tr>}
            </tbody>
          </table>
        </section>
        <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 10 }}>Adapter process heartbeats</h2>
        <section style={{ overflowX: "auto", border: "1px solid #334155", borderRadius: 12 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 560 }}>
            <thead><tr style={{ textAlign: "left", background: "rgba(148,163,184,.1)" }}>
              {["Broker", "Adapter", "Last heartbeat", "Process status"].map(label => <th key={label} style={{ padding: 12 }}>{label}</th>)}
            </tr></thead>
            <tbody>
              {data.heartbeats.map(item => <tr key={item.adapterId + item.broker} style={{ borderTop: "1px solid #334155" }}>
                <td style={{ padding: 12 }}>{item.broker}</td><td>{item.adapterId}</td>
                <td>{(item.ageMs / 1000).toFixed(1)}s ago</td>
                <td style={{ color: statusColor[item.status], fontWeight: 700 }}>{item.status.toUpperCase()}</td>
              </tr>)}
              {!data.heartbeats.length && <tr><td colSpan={4} style={{ padding: 18, opacity: .7 }}>No adapter process heartbeats received yet.</td></tr>}
            </tbody>
          </table>
        </section>
        <p style={{ fontSize: 13, opacity: .7, lineHeight: 1.6, marginTop: 16 }}>{data.interpretation}</p>
      </>}
      <p style={{ fontSize: 12, opacity: .6, marginTop: 24 }}>The token stays in this page's memory only and is sent to this Kelnix server's authenticated health endpoint. Use this page only on a trusted connection.</p>
    </main>
  );
}

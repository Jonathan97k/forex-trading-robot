"use client";

import { useEffect, useState } from "react";

type Quote = {
  broker: string;
  adapterId?: string;
  symbol: string;
  pair: string;
  bid: number;
  ask: number;
  brokerTimeMs: number | null;
  receivedAtMs: number;
  ageMs: number;
  fresh: boolean;
};
type Payload = { quotes: Quote[]; generatedAtMs: number; note: string };

export default function BridgeMonitorPage() {
  const [data, setData] = useState<Payload>({ quotes: [], generatedAtMs: 0, note: "" });
  const [error, setError] = useState("");

  useEffect(() => {
    let stopped = false;
    const load = async () => {
      try {
        const response = await fetch("/api/bridge/quotes", { cache: "no-store" });
        if (!response.ok) throw new Error("Bridge endpoint unavailable");
        const payload = await response.json() as Payload;
        if (!stopped) { setData(payload); setError(""); }
      } catch {
        if (!stopped) setError("Could not read bridge quotes. Check that the local app is running.");
      }
    };
    load();
    const timer = setInterval(load, 1000);
    return () => { stopped = true; clearInterval(timer); };
  }, []);

  return (
    <main style={{ maxWidth: 1050, margin: "40px auto", padding: 24, color: "#edf3f8", fontFamily: "Arial, sans-serif" }}>
      <nav style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}><div style={{ display: "flex", gap: 16 }}><a href="/" style={{ color: "#32d49a" }}>← Overview</a><a href="/connectors" style={{ color: "#32d49a" }}>Broker connections</a><a href="/install" style={{ color: "#32d49a" }}>Installation guide</a><a href="/setup" style={{ color: "#32d49a" }}>Setup wizard</a></div><a href="/connectors/health" style={{ color: "#32d49a" }}>Connection health →</a></nav>
      <h1 style={{ marginBottom: 8 }}>Multi-broker quote monitor</h1>
      <p style={{ color: "#91a1b1" }}>Read-only market observations received from all connected broker adapters.</p>
      {error && <p role="alert" style={{ color: "#ff9b8e" }}>{error}</p>}
      <div style={{ overflowX: "auto", border: "1px solid #263747", borderRadius: 10 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 650 }}>
          <thead><tr style={{ background: "#14212e", textAlign: "left" }}>
            {["Broker", "Adapter", "Instrument", "Bid", "Ask", "Spread", "Last received", "Status"].map((h) => <th key={h} style={{ padding: 13 }}>{h}</th>)}
          </tr></thead>
          <tbody>
            {data.quotes.map((q) => <tr key={q.broker + q.pair} style={{ borderTop: "1px solid #263747" }}>
              <td style={{ padding: 13 }}>{q.broker}</td>
              <td>{q.adapterId ?? "legacy-feed"}</td>
              <td>{q.pair}</td>
              <td>{q.bid.toFixed(q.pair.includes("JPY") ? 3 : 5)}</td>
              <td>{q.ask.toFixed(q.pair.includes("JPY") ? 3 : 5)}</td>
              <td>{(q.ask - q.bid).toFixed(q.pair.includes("JPY") ? 3 : 5)}</td>
              <td>{(q.ageMs / 1000).toFixed(1)}s ago</td>
              <td style={{ color: q.fresh ? "#32d49a" : "#e5b65d" }}>{q.fresh ? "FRESH" : "STALE"}</td>
            </tr>)}
            {!data.quotes.length && <tr><td colSpan={8} style={{ padding: 22, color: "#91a1b1" }}>No quotes received yet. Configure a supported broker adapter and connect a demo account.</td></tr>}
          </tbody>
        </table>
      </div>
      <p style={{ color: "#91a1b1", fontSize: 13, marginTop: 16 }}>{data.note}</p>
      <p style={{ color: "#e5b65d", fontSize: 13 }}>This monitor does not establish that quotes are executable or synchronized across brokers. Use demo accounts for testing.</p>
    </main>
  );
}

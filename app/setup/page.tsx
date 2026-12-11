"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";

type SetupReport = {
  generatedAt: string;
  runtime: { node: string; platform: string };
  database: "not_configured" | "connected" | "unavailable";
  storage: string;
  secrets: Record<string, boolean>;
  safety: { valuesExposed: boolean; mode: string; executionEnabled: boolean };
};

const secretLabels: Record<string, string> = {
  mt4Mt5Bridge: "MT4 / MT5 bridge token",
  aiAgent: "External AI agent token",
  geminiAgent: "Gemini System Agent",
  assistantRepairEnabled: "Safe database repair permission",
  genericIngestion: "Generic / cTrader ingestion token",
  oanda: "OANDA account credentials",
  ctrader: "cTrader application credentials",
};

function Status({ ok, children }: { ok: boolean; children: ReactNode }) {
  return <span className={ok ? "setup-status good" : "setup-status pending"}>{ok ? "READY" : "ACTION NEEDED"} · {children}</span>;
}

export default function SetupPage() {
  const [report, setReport] = useState<SetupReport | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/setup/check", { cache: "no-store" });
      if (!response.ok) throw new Error("Setup checks could not be completed.");
      setReport(await response.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Setup checks failed.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const platform = report?.runtime.platform === "win32" ? "Windows" : report?.runtime.platform === "linux" ? "Linux" : report?.runtime.platform ?? "Checking";

  return <main className="control-shell">
    <nav className="control-nav">
      <Link href="/" className="control-brand"><span className="brand-mark">K</span> KELNIX <span>MARKET INTELLIGENCE</span></Link>
      <div className="control-links"><Link href="/">Overview</Link><Link href="/connectors">Broker connections</Link><Link href="/assistant">System agent</Link><Link href="/install">Installation guide</Link><Link href="/connectors/health">Connection health</Link></div>
    </nav>
    <header className="control-hero">
      <div><p className="control-kicker">FIRST-RUN CONFIGURATION / DIAGNOSTICS</p><h1>Setup wizard</h1>
      <p>Check the local application runtime, secret configuration and database connectivity. This page reports whether settings exist; it never displays secret values.</p></div>
      <div className="control-summary"><strong>{platform}</strong><span>Detected runtime</span><small>{report?.runtime.node ?? "Checking Node.js…"}</small></div>
    </header>
    <section className="control-callout"><strong>Read-only by design</strong><span>These checks do not log in to a broker, compile terminal plugins, or place orders. Broker account authorization and real quote ingestion must be verified separately.</span></section>
    <section className="connector-detail setup-panel">
      <div className="detail-title-row"><div><p className="control-kicker">SYSTEM CHECKS</p><h2>Installation readiness</h2></div><button type="button" onClick={() => void refresh()} disabled={loading}>{loading ? "Checking…" : "Run checks again"}</button></div>
      {error && <p role="alert">{error}</p>}
      {!report && !error && <p>Checking server configuration…</p>}
      {report && <>
        <div className="setup-check"><div><strong>Node.js runtime</strong><small>{report.runtime.node} · {report.runtime.platform}</small></div><Status ok={Number(report.runtime.node.replace(/^v/, "").split(".")[0]) >= 20}>Node 20+</Status></div>
        <div className="setup-check"><div><strong>Persistent database</strong><small>{report.database === "connected" ? "PostgreSQL connection verified." : report.database === "unavailable" ? "DATABASE_URL is set but the connection failed." : "Using local JSONL storage; suitable for one local app process."}</small></div><Status ok={report.database !== "unavailable"}>{report.database === "connected" ? "PostgreSQL" : report.database === "not_configured" ? "Local storage" : "Database error"}</Status></div>
        {Object.entries(report.secrets).map(([key, ready]) => <div className="setup-check" key={key}><div><strong>{secretLabels[key] ?? key}</strong><small>{ready ? "Configuration is present. Value remains hidden." : "Not configured. Add it only if you intend to use this adapter."}</small></div><Status ok={ready}>{ready ? "Configured" : "Optional"}</Status></div>)}
        <p className="setup-footnote">Checked {new Date(report.generatedAt).toLocaleString()} · Storage: {report.storage} · Secret values exposed: {String(report.safety.valuesExposed)}</p>
      </>}
    </section>
    <div className="connector-layout setup-columns">
      <section className="connector-detail"><p className="control-kicker">WINDOWS 10 / 11</p><h2>Install on Windows</h2><ol><li>Install Git for Windows and Node.js 20 LTS or newer.</li><li>Open PowerShell and clone the repository, then enter its folder.</li><li>Run <code>Set-ExecutionPolicy -Scope Process Bypass</code> if PowerShell blocks the setup script.</li><li>Run <code> .\scripts\install-windows.ps1</code>, edit <code>.env.local</code>, then run <code>.\scripts\start-kelnix.ps1</code>.</li></ol><Link href="/install#windows">Full Windows instructions →</Link></section>
      <section className="connector-detail"><p className="control-kicker">LINUX / KALI</p><h2>Install on Linux</h2><ol><li>Install Git and Node.js 20+.</li><li>Clone the repository and run <code>npm install</code>.</li><li>Copy <code>.env.example</code> to <code>.env.local</code> and configure the tokens you need.</li><li>Run <code>npm run dev</code> and return here to verify the setup.</li></ol><Link href="/install#linux">Linux installation instructions →</Link></section>
    </div>
    <div className="install-links"><Link href="/connectors">Configure a broker →</Link><Link href="/bridge">Open quote monitor →</Link><Link href="/connectors/health">Check connection health →</Link></div>
  </main>;
}

"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";

type Connector = {
  id: string; name: string; kind: string; status: "available" | "planned" | "requires_broker_access";
  description: string; requirements: string[];
};

const CONNECTORS: Connector[] = [
  { id: "mt4-bridge", name: "MetaTrader 4", kind: "Terminal bridge", status: "available", description: "Read-only Expert Advisor sends broker bid/ask observations from an MT4 terminal.", requirements: ["MT4 terminal", "KelnixQuoteBridge.mq4", "MT4_BRIDGE_TOKEN"] },
  { id: "mt5-bridge", name: "MetaTrader 5", kind: "Terminal bridge", status: "available", description: "Read-only Expert Advisor sends broker bid/ask observations from an MT5 terminal.", requirements: ["MT5 terminal", "KelnixQuoteBridge.mq5", "MT4_BRIDGE_TOKEN"] },
  { id: "oanda-rest", name: "OANDA v20", kind: "REST API", status: "available", description: "Server-side pricing connector. Credentials stay on the Kelnix server.", requirements: ["OANDA account ID", "OANDA API token"] },
  { id: "deriv-public", name: "Deriv public feed", kind: "Public WebSocket", status: "available", description: "Public indicative tick feed. It is not treated as executable bid/ask liquidity.", requirements: ["Network access to Deriv WebSocket"] },
  { id: "ctrader-open-api", name: "cTrader Open API", kind: "Python sidecar", status: "available", description: "Official Spotware Open API sidecar for read-only spot quote subscriptions.", requirements: ["Approved Open API application", "Accounts-only OAuth access", "Python 3.10+"] },
  { id: "fix-session", name: "FIX market data", kind: "FIX protocol", status: "requires_broker_access", description: "For brokers that explicitly grant a FIX market-data session and entitlement.", requirements: ["FIX endpoint and CompIDs", "Broker credentials", "Market-data entitlement"] },
  { id: "rest-websocket-custom", name: "Custom REST / WebSocket", kind: "Custom adapter", status: "planned", description: "Adapter template for other brokers with a documented, permitted market-data API.", requirements: ["Broker API documentation", "Authorized credentials"] },
  { id: "desktop-terminal", name: "Desktop terminal", kind: "Local adapter", status: "planned", description: "Future supported plugin or user-authorized local interface. No credential scraping.", requirements: ["Supported terminal", "Documented local integration"] },
];

const statusText = (status: Connector["status"]) => status === "available" ? "ADAPTER AVAILABLE" : status === "planned" ? "ROADMAP" : "BROKER ACCESS REQUIRED";

export default function ConnectorsPage() {
  const [catalog, setCatalog] = useState<Connector[]>(CONNECTORS);
  const [selectedId, setSelectedId] = useState("mt5-bridge");
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/connectors", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Connector catalog unavailable");
        const payload = await response.json();
        if (!cancelled && Array.isArray(payload.connectors)) {
          setCatalog(payload.connectors as Connector[]);
        }
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, []);

  const selected = catalog.find((item) => item.id === selectedId) ?? catalog[0];
  const visible = useMemo(
    () => catalog.filter((item) => filter === "all" || item.status === filter),
    [catalog, filter]
  );

  return (
    <main className="control-shell">
      <nav className="control-nav">
        <Link href="/" className="control-brand"><span className="brand-mark">K</span> KELNIX <span>MARKET INTELLIGENCE</span></Link>
        <div className="control-links"><Link href="/">Overview</Link><Link href="/bridge">Quote monitor</Link><Link href="/connectors/health">Connection health</Link><Link href="/install">Installation guide</Link><Link href="/setup">Setup wizard</Link></div>
      </nav>

      <header className="control-hero">
        <div><p className="control-kicker">CONNECTIVITY CONTROL CENTER / READ-ONLY</p>
          <h1>Broker connections</h1>
          <p>Bring multiple brokers into one normalized market-data workspace. Choose a connection method, follow its setup instructions, then verify incoming quotes and heartbeats.</p>
        </div>
        <div className="control-summary"><strong>{catalog.filter((item) => item.status === "available").length}</strong><span>implemented adapter types</span><small>Not all are account-authenticated or live-tested yet.</small></div>
      </header>

      <section className="control-callout"><strong>Before connecting</strong><span>Use demo accounts first. “Adapter available” means code exists; it does not mean your broker account is connected. No orders are placed by this platform.</span></section>

      <div className="connector-layout">
        <section className="connector-list-panel">
          <div className="connector-list-head"><div><p className="control-kicker">CONNECTION METHODS</p><h2>Choose an adapter</h2></div>
            <select aria-label="Filter adapters" value={filter} onChange={(event) => setFilter(event.target.value)}>
              <option value="all">All methods</option><option value="available">Adapter available</option><option value="requires_broker_access">Broker access required</option><option value="planned">Roadmap</option>
            </select>
          </div>
          <div className="connector-cards">
            {visible.map((item) => <button type="button" key={item.id} onClick={() => setSelectedId(item.id)} className={"connector-choice " + (selectedId === item.id ? "selected" : "")}>
              <span className="connector-choice-top"><span className="connector-method">{item.kind}</span><span className={"connector-state " + item.status}>{item.status === "available" ? "READY TO CONFIGURE" : item.status === "planned" ? "PLANNED" : "ENTITLEMENT"}</span></span>
              <strong>{item.name}</strong><span className="connector-description">{item.description}</span>
              <span className="connector-choice-bottom">{item.requirements.length} requirements <span>View setup →</span></span>
            </button>)}
          </div>
        </section>

        <aside className="connector-detail">
          <p className="control-kicker">SELECTED CONNECTION</p>
          <div className="detail-title-row"><div><h2>{selected.name}</h2><span>{selected.kind}</span></div><span className={"connector-state " + selected.status}>{statusText(selected.status)}</span></div>
          <p className="detail-description">{selected.description}</p>
          <h3>What you need</h3><ul className="requirements-list">{selected.requirements.map((item) => <li key={item}>{item}</li>)}</ul>
          {selected.id === "mt4-bridge" || selected.id === "mt5-bridge" ? <div className="setup-instructions">
            <h3>Connect this terminal</h3>
            <ol>
              <li>Start Kelnix and keep it running on the computer or private network reachable by the terminal.</li>
              <li>Open the matching source file in MetaEditor: <code>{selected.id === "mt4-bridge" ? "mt4/KelnixQuoteBridge.mq4" : "mt5/KelnixQuoteBridge.mq5"}</code>. Compile it and attach the EA to each symbol chart you want to collect.</li>
              <li>Set <code>BridgeToken</code> to the server's <code>MT4_BRIDGE_TOKEN</code>. Give every broker/account a distinct <code>BrokerLabel</code>.</li>
              <li>Set <code>BridgeUrl</code> to <code>http://127.0.0.1:3000/api/bridge/quotes/batch</code> and <code>HeartbeatUrl</code> to <code>http://127.0.0.1:3000/api/connectors/heartbeat</code>. If terminal is on another PC, use the Kelnix PC's private LAN address instead.</li>
              <li>In terminal settings, enable WebRequest for the Kelnix origin. Open <code>/bridge</code> and <code>/connectors/health</code> to verify data.</li>
            </ol>
            <div className="detail-note">One EA per chart/symbol. WebRequest is synchronous and buffering is bounded; this is best-effort collection, not guaranteed lossless capture.</div>
          </div> : selected.id === "oanda-rest" ? <div className="setup-instructions">
            <h3>Configure OANDA</h3><ol><li>Create or use an OANDA v20 practice account.</li><li>Generate a v20 API token in OANDA account management.</li><li>Put <code>OANDA_ENV=practice</code>, <code>OANDA_ACCOUNT_ID</code>, and <code>OANDA_API_TOKEN</code> in the server's private <code>.env.local</code>.</li><li>Restart Kelnix and check the Overview dashboard for the OANDA feed status.</li></ol>
            <div className="detail-note">Never put the OANDA token in browser code, a public repository, or a chat.</div>
          </div> : selected.id === "ctrader-open-api" ? <div className="setup-instructions">
            <h3>Configure cTrader</h3><ol><li>Register an application in the official <a href="https://openapi.ctrader.com/" target="_blank" rel="noreferrer">cTrader Open API portal</a> and obtain approval.</li><li>Set the client ID, secret, redirect URI and demo environment in <code>.env.local</code>.</li><li>Install sidecar dependencies using the commands in the installation guide.</li><li>Start the Next.js app, then start <code>ctrader/kelnix_ctrader_quotes.py</code> in a separate terminal.</li><li>Authorize accounts-only access and verify the feed in Connection health.</li></ol>
            <div className="detail-note">The sidecar has not yet been validated against your own cTrader application and demo account.</div>
          </div> : selected.id === "deriv-public" ? <div className="setup-instructions"><h3>Feed behavior</h3><p>The public Deriv WebSocket is enabled by the main dashboard. No trading token is required. The feed is indicative and is excluded from executable bid/ask comparisons.</p></div> : selected.status === "requires_broker_access" ? <div className="setup-instructions"><h3>Broker entitlement first</h3><p>Ask the broker for a market-data FIX session, endpoint, CompIDs, credentials, and permission for the instruments you need. The FIX adapter is not implemented yet; do not enter credentials until an approved connector is built and reviewed.</p></div> : <div className="setup-instructions"><h3>Not yet implemented</h3><p>This is a planned adapter category, not a working connection. We need the broker's official API documentation and a permitted authentication method before implementing it.</p></div>}
          <div className="detail-actions"><Link className="primary-action" href="/install">Full installation guide <span>→</span></Link><Link className="secondary-action" href="/connectors/health">Verify connection health</Link></div>
        </aside>
      </div>

      <section className="connection-flow"><div><p className="control-kicker">STANDARD WORKFLOW</p><h2>From broker to verified feed</h2></div>
        <div className="flow-steps"><div><b>01</b><strong>Select method</strong><span>Match broker to an authorized API, terminal or FIX access.</span></div><div><b>02</b><strong>Configure privately</strong><span>Keep credentials on the server or terminal, never in the UI.</span></div><div><b>03</b><strong>Start adapter</strong><span>Run the EA or sidecar and subscribe to approved symbols.</span></div><div><b>04</b><strong>Verify observations</strong><span>Check quote freshness, heartbeat, symbol mapping and history.</span></div></div>
      </section>
      <footer className="control-footer"><span>KELNIX MARKET INTELLIGENCE · READ-ONLY</span><span><Link href="/">Overview</Link> · <Link href="/bridge">Quotes</Link> · <Link href="/install">Install</Link></span></footer>
    </main>
  );
}

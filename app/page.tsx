"use client";

import { useEffect, useMemo, useState } from "react";

type Pair = "EUR/USD" | "GBP/USD" | "USD/JPY" | "AUD/USD";
type FeedQuote = {
  bid: number;
  ask: number;
  quote?: number;
  time: number;
  bidAskAvailable: boolean;
  status?: string;
};
type OandaQuote = {
  pair: Pair;
  bid: number;
  ask: number;
  time: string;
  status: string;
};
type Signal = {
  id: string;
  pair: Pair;
  direction: string;
  grossPips: number;
  netPips: number;
  createdAt: number;
};

const PAIRS: { pair: Pair; derivSymbol: string; oandaInstrument: string; pip: number }[] = [
  { pair: "EUR/USD", derivSymbol: "frxEURUSD", oandaInstrument: "EUR_USD", pip: 0.0001 },
  { pair: "GBP/USD", derivSymbol: "frxGBPUSD", oandaInstrument: "GBP_USD", pip: 0.0001 },
  { pair: "USD/JPY", derivSymbol: "frxUSDJPY", oandaInstrument: "USD_JPY", pip: 0.01 },
  { pair: "AUD/USD", derivSymbol: "frxAUDUSD", oandaInstrument: "AUD_USD", pip: 0.0001 },
];

const SYMBOL_TO_PAIR = Object.fromEntries(PAIRS.map((item) => [item.derivSymbol, item.pair])) as Record<string, Pair>;

function fmt(value?: number, pair?: Pair) {
  if (value === undefined || !Number.isFinite(value)) return "—";
  return value.toFixed(pair === "USD/JPY" ? 3 : 5);
}
function ageLabel(time?: number) {
  if (!time) return "Waiting";
  const seconds = Math.max(0, Math.floor((Date.now() - time) / 1000));
  return seconds < 2 ? "Just now" : `${seconds}s ago`;
}

export default function Home() {
  const [derivQuotes, setDerivQuotes] = useState<Partial<Record<Pair, FeedQuote>>>({});
  const [oandaQuotes, setOandaQuotes] = useState<Partial<Record<Pair, OandaQuote>>>({});
  const [derivStatus, setDerivStatus] = useState("Connecting");
  const [oandaStatus, setOandaStatus] = useState("Checking setup");
  const [oandaMessage, setOandaMessage] = useState("");
  const [oandaEnvironment, setOandaEnvironment] = useState("practice");
  const [extraCosts, setExtraCosts] = useState("0.3");
  const [minimumEdge, setMinimumEdge] = useState("0.5");
  const [signals, setSignals] = useState<Signal[]>([]);
  const [lastRefresh, setLastRefresh] = useState<number | null>(null);

  useEffect(() => {
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;
    const wsUrl = process.env.NEXT_PUBLIC_DERIV_WS_URL || "wss://api.derivws.com/trading/v1/options/ws/public";

    const connect = () => {
      if (disposed) return;
      setDerivStatus("Connecting");
      socket = new WebSocket(wsUrl);
      socket.onopen = () => {
        setDerivStatus("Live");
        PAIRS.forEach((item, index) => {
          socket?.send(JSON.stringify({ ticks: item.derivSymbol, subscribe: 1, req_id: index + 1 }));
        });
      };
      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.error) {
            setDerivStatus("Feed error");
            return;
          }
          if (data.msg_type !== "tick" || !data.tick) return;
          const tick = data.tick as {
            symbol?: string; quote?: number; bid?: number; ask?: number; epoch?: number;
          };
          const symbol = tick.symbol || data.echo_req?.ticks;
          const pair = SYMBOL_TO_PAIR[symbol];
          if (!pair) return;
          if (Number.isFinite(Number(tick.quote))) {
            void fetch("/api/market/quotes", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ symbol, quote: Number(tick.quote), providerTimeMs: (Number(tick.epoch) || 0) * 1000 }),
            }).catch(() => undefined);
          }
          const hasBidAsk = Number.isFinite(tick.bid) && Number.isFinite(tick.ask);
          const quote = Number(tick.quote);
          setDerivQuotes((current) => ({
            ...current,
            [pair]: {
              bid: hasBidAsk ? Number(tick.bid) : Number.NaN,
              ask: hasBidAsk ? Number(tick.ask) : Number.NaN,
              quote,
              time: (Number(tick.epoch) || Date.now() / 1000) * 1000,
              bidAskAvailable: hasBidAsk,
            },
          }));
        } catch {
          // Ignore malformed messages; the connection status remains visible.
        }
      };
      socket.onerror = () => setDerivStatus("Connection issue");
      socket.onclose = () => {
        if (!disposed) {
          setDerivStatus("Reconnecting");
          reconnectTimer = setTimeout(connect, 2500);
        }
      };
    };

    connect();
    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, []);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setInterval> | undefined;

    const loadPrices = async () => {
      try {
        const response = await fetch("/api/oanda/pricing", { cache: "no-store" });
        const data = await response.json();
        if (stopped) return;
        setOandaEnvironment(data.environment || "practice");
        if (!data.configured) {
          setOandaStatus("Not configured");
          setOandaMessage(data.message || "Add OANDA practice credentials to the server environment.");
          setOandaQuotes({});
          return;
        }
        if (!response.ok || data.error) {
          setOandaStatus("Feed error");
          setOandaMessage(data.error || "OANDA request failed.");
          return;
        }
        const next: Partial<Record<Pair, OandaQuote>> = {};
        (data.prices || []).forEach((price: OandaQuote) => {
          next[price.pair] = { ...price, time: data.receivedAt || price.time };
        });
        setOandaQuotes(next);
        setOandaStatus(Object.keys(next).length ? "Live" : "No prices");
        setOandaMessage("");
        setLastRefresh(Date.now());
      } catch {
        if (!stopped) {
          setOandaStatus("Connection issue");
          setOandaMessage("Could not load OANDA prices. Check the deployment and API credentials.");
        }
      }
    };

    loadPrices();
    timer = setInterval(loadPrices, 3000);
    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
    };
  }, []);

  const rows = useMemo(() => PAIRS.map((item) => {
    const deriv = derivQuotes[item.pair];
    const oanda = oandaQuotes[item.pair];
    const cost = Math.max(0, Number(extraCosts) || 0);
    const fresh = Boolean(
      deriv && oanda &&
      Date.now() - deriv.time < 10000 &&
      Date.now() - new Date(oanda.time).getTime() < 15000
    );
    const executable = Boolean(fresh && deriv?.bidAskAvailable);
    const dToO = executable ? ((Number(oanda?.bid) - Number(deriv?.ask)) / item.pip) : null;
    const oToD = executable ? ((Number(deriv?.bid) - Number(oanda?.ask)) / item.pip) : null;
    const bestGross = Math.max(dToO ?? -Infinity, oToD ?? -Infinity);
    const direction = bestGross === -Infinity || bestGross <= 0
      ? "No positive cross"
      : bestGross === dToO
        ? "Buy Deriv · Sell OANDA"
        : "Buy OANDA · Sell Deriv";
    const gross = bestGross > 0 && Number.isFinite(bestGross) ? bestGross : null;
    const net = gross === null ? null : gross - cost;
    return {
      ...item, deriv, oanda, fresh, executable, direction, gross, net,
      dToO, oToD,
      derivSpread: deriv?.bidAskAvailable ? (deriv.ask - deriv.bid) / item.pip : null,
      oandaSpread: oanda ? (oanda.ask - oanda.bid) / item.pip : null,
    };
  }), [derivQuotes, oandaQuotes, extraCosts]);

  const positiveCount = rows.filter((row) => row.executable && row.net !== null && row.net >= (Number(minimumEdge) || 0)).length;

  useEffect(() => {
    const threshold = Number(minimumEdge) || 0;
    const now = Date.now();
    const candidates = rows.filter((row) => row.executable && row.net !== null && row.net >= threshold);
    if (!candidates.length) return;
    setSignals((current) => {
      const additions: Signal[] = [];
      candidates.forEach((row) => {
        const existing = current.find((signal) => signal.pair === row.pair && signal.direction === row.direction);
        if (!existing || now - existing.createdAt > 15000) {
          additions.push({
            id: `${row.pair}-${now}`,
            pair: row.pair,
            direction: row.direction,
            grossPips: row.gross ?? 0,
            netPips: row.net ?? 0,
            createdAt: now,
          });
        }
      });
      return [...additions, ...current].slice(0, 30);
    });
  }, [rows, minimumEdge]);

  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="#">
          <span className="brand-mark">FX</span>
          <span>EDGE<span className="brand-muted">WATCH</span></span>
        </a>
        <div className="topbar-right">
          <a className="topbar-link" href="/connectors">BROKERS</a>
          <a className="topbar-link" href="/assistant">AI ASSISTANT</a>
          <a className="topbar-link" href="/install">INSTALL</a>\n          <a className="topbar-link" href="/setup">SETUP</a>
          <a className="topbar-link" href="/connectors/health">HEALTH</a>
          <a className="topbar-link" href="/bridge">QUOTES</a>
          <span className="mode-pill"><span className="pulse-dot" /> READ-ONLY MONITOR</span>
          <span className="utc-clock">LIVE MARKET DATA</span>
        </div>
      </header>

      <section className="hero">
        <div>
          <div className="eyebrow"><span className="eyebrow-line" /> CROSS-BROKER PRICE INTELLIGENCE</div>
          <h1>Forex <span>Arbitrage Scanner</span></h1>
          <p className="hero-copy">Compare executable bid/ask prices across brokers. Detect price gaps, account for costs, and study whether an edge survives.</p>
        </div>
        <div className="hero-meta">
          <div className="meta-label">SCANNING</div>
          <div className="meta-value">04 <span>currency pairs</span></div>
          <div className="meta-sub">EUR/USD · GBP/USD · USD/JPY · AUD/USD</div>
        </div>
      </section>

      <section className="feed-grid">
        <FeedCard name="Deriv" detail="Public WebSocket · indicative ticks" status={derivStatus} tone={derivStatus === "Live" ? "good" : "muted"} />
        <FeedCard name="OANDA" detail={`v20 pricing · ${oandaEnvironment} · polled every 3s`} status={oandaStatus} tone={oandaStatus === "Live" ? "good" : oandaStatus === "Feed error" ? "bad" : "muted"} />
        <div className="metric-card">
          <div className="metric-label">CURRENT NET SIGNALS</div>
          <div className={`metric-value ${positiveCount ? "positive" : ""}`}>{positiveCount.toString().padStart(2, "0")}</div>
          <div className="metric-foot">Above your minimum edge</div>
        </div>
      </section>

      {oandaMessage && (
        <section className="notice">
          <div className="notice-icon">!</div>
          <div><strong>OANDA feed setup</strong><p>{oandaMessage}</p></div>
        </section>
      )}

      <section className="section-head">
        <div>
          <div className="eyebrow">LIVE MARKET COMPARISON</div>
          <h2>Price monitor</h2>
        </div>
        <div className="refresh-note"><span className="refresh-dot" /> OANDA refresh: 3 sec <span className="refresh-divider">·</span> {lastRefresh ? `Updated ${ageLabel(lastRefresh)}` : "Awaiting first quote"}</div>
      </section>

      <section className="table-wrap">
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>PAIR</th>
                <th><span className="provider-dot deriv-dot" /> DERIV PRICE</th>
                <th><span className="provider-dot oanda-dot" /> OANDA BID / ASK</th>
                <th>SPREAD (PIPS)</th>
                <th>BEST GROSS GAP</th>
                <th>NET EDGE</th>
                <th>STATUS</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.pair}>
                  <td><strong className="pair-name">{row.pair}</strong><span className="pair-type">SPOT FX</span></td>
                  <td>
                    <div className="quote-pair">{row.deriv?.bidAskAvailable ? <><span>{fmt(row.deriv.bid, row.pair)}</span><span>{fmt(row.deriv.ask, row.pair)}</span></> : <span>{row.deriv ? `Indicative ${fmt(row.deriv.quote, row.pair)}` : "—"}</span>}</div>
                    <div className="cell-note">{row.deriv ? (row.deriv.bidAskAvailable ? `Bid/ask · ${ageLabel(row.deriv.time)}` : `Indicative tick · ${ageLabel(row.deriv.time)}`) : "Waiting for tick"}</div>
                  </td>
                  <td>
                    <div className="quote-pair"><span>{fmt(row.oanda?.bid, row.pair)}</span><span>{fmt(row.oanda?.ask, row.pair)}</span></div>
                    <div className="cell-note">{row.oanda ? ageLabel(new Date(row.oanda.time).getTime()) : "Waiting for price"}</div>
                  </td>
                  <td><div className="spread-values"><span>{row.derivSpread === null ? "—" : row.derivSpread.toFixed(2)}</span><span>{row.oandaSpread === null ? "—" : row.oandaSpread.toFixed(2)}</span></div><div className="cell-note">Deriv / OANDA</div></td>
                  <td>{row.gross === null ? <span className="dim">—</span> : <strong className="number-value">{row.gross.toFixed(2)} <small>pips</small></strong>}<div className="cell-note">{row.gross === null ? "No positive gap" : row.direction}</div></td>
                  <td>{row.net === null ? <span className="dim">—</span> : <strong className={row.net >= (Number(minimumEdge) || 0) ? "number-value positive" : "number-value"}>{row.net.toFixed(2)} <small>pips</small></strong>}<div className="cell-note">After estimated costs</div></td>
                  <td><span className={`status-tag ${row.executable ? "status-ready" : row.deriv && row.oanda ? "status-indicative" : "status-wait"}`}>{row.executable ? "COMPARABLE" : row.deriv && row.oanda ? "INDICATIVE" : "WAITING"}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="table-foot"><span>All prices are provider quotes, not guaranteed fills.</span><span>Signals require fresh bid/ask on both feeds; Deriv public ticks may be indicative only.</span></div>
      </section>

      <section className="lower-grid">
        <div className="panel">
          <div className="panel-head"><div><div className="eyebrow">SIGNAL FILTERS</div><h3>Opportunity settings</h3></div><span className="settings-icon">⚙</span></div>
          <div className="setting-row">
            <div><strong>Estimated extra costs</strong><p>Commission, slippage and fees, round trip</p></div>
            <label className="number-input"><input type="number" min="0" step="0.1" value={extraCosts} onChange={(event) => setExtraCosts(event.target.value)} /><span>pips</span></label>
          </div>
          <div className="setting-row">
            <div><strong>Minimum net edge</strong><p>Only flag signals at or above this level</p></div>
            <label className="number-input"><input type="number" min="0" step="0.1" value={minimumEdge} onChange={(event) => setMinimumEdge(event.target.value)} /><span>pips</span></label>
          </div>
          <div className="method-note"><strong>Calculation</strong><p>Buy at the lower provider ask and sell at the higher provider bid. The displayed net edge subtracts your estimated additional costs. Provider spreads are already reflected in bid/ask. Indicative Deriv ticks are never used to calculate a signal.</p></div>
        </div>

        <div className="panel">
          <div className="panel-head"><div><div className="eyebrow">SESSION LOG</div><h3>Detected opportunities</h3></div><span className="log-count">{signals.length.toString().padStart(2, "0")} EVENTS</span></div>
          {signals.length ? (
            <div className="signal-list">
              {signals.slice(0, 6).map((signal) => (
                <div className="signal-row" key={signal.id}>
                  <span className="signal-icon">↗</span>
                  <div className="signal-main"><strong>{signal.pair}</strong><span>{signal.direction}</span></div>
                  <div className="signal-result"><strong className="positive">+{signal.netPips.toFixed(2)}</strong><span>net pips</span></div>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state"><div className="empty-orbit">◎</div><strong>No qualifying signals yet</strong><p>Signals appear when both feeds are fresh and the estimated net edge reaches your threshold.</p></div>
          )}
        </div>
      </section>

      <section className="setup-panel">
        <div className="setup-title"><div className="eyebrow">CONNECT YOUR SECOND FEED</div><h2>OANDA practice setup</h2><p>The OANDA feed is protected by server-side credentials. No token is exposed to the browser.</p></div>
        <div className="setup-steps">
          <div className="setup-step"><span>01</span><div><strong>Create or open an OANDA v20 practice account</strong><p>Use a practice account for initial testing.</p></div></div>
          <div className="setup-step"><span>02</span><div><strong>Generate a v20 API token</strong><p>From OANDA Account Management, enable API access and create a token.</p></div></div>
          <div className="setup-step"><span>03</span><div><strong>Add three server environment variables</strong><p><code>OANDA_ENV=practice</code>, <code>OANDA_ACCOUNT_ID</code>, and <code>OANDA_API_TOKEN</code>.</p></div></div>
        </div>
        <div className="setup-warning"><span>SECURITY</span> Never paste your API token into this dashboard, a public repository, or chat. Add it only in Vercel Environment Variables.</div>
      </section>

      <footer className="footer"><span>KELNIX <b>·</b> MULTI-BROKER MARKET DATA</span><span>READ-ONLY BUILD 0.1 <b>·</b> NOT AN EXECUTION PLATFORM</span></footer>
    </main>
  );
}

function FeedCard({ name, detail, status, tone }: { name: string; detail: string; status: string; tone: string }) {
  return (
    <div className="feed-card">
      <div className="feed-card-top"><span className={`feed-symbol ${name === "Deriv" ? "feed-deriv" : "feed-oanda"}`}>{name === "Deriv" ? "D" : "O"}</span><span className={`connection ${tone}`}><i />{status}</span></div>
      <div className="feed-name">{name}</div>
      <div className="feed-detail">{detail}</div>
    </div>
  );
}

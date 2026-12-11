# Forex Arbitrage Scanner

A read-only forex market-data research dashboard. It currently compares Deriv public ticks with OANDA v20 practice pricing and now includes an authenticated MetaTrader quote bridge for brokers that do not offer a convenient public developer API.

## Current capabilities

- Deriv public WebSocket market-data feed.
- OANDA v20 practice pricing feed (server-side token).
- MT4 quote bridge: an Expert Advisor forwards broker bid/ask observations to the scanner.
- MT5 quote bridge: an Expert Advisor forwards broker bid/ask observations to the scanner.
- Separate live bridge monitor at `/bridge`.
- Bid/ask comparison, estimated costs and an opportunity log for the existing Deriv/OANDA comparison.
- Append-only local observation history for Deriv, OANDA and MT4/MT5 feeds.
- Authenticated historical tick query for AI research tools.
- Read-only by design: no order placement or real-money execution.

## Local setup on Kali Linux / Linux

Requirements: Node.js 20 or newer, npm, and (for broker terminals) MT4 or MT5 running in Wine or on a separate Windows machine that can reach the scanner host.

1. Clone the repository and install dependencies:

   ```bash
   git clone https://github.com/Jonathan97k/forex-trading-robot.git
   cd forex-trading-robot
   npm install
   ```

2. Create the local environment file and set a long random bridge secret:

   ```bash
   cp .env.example .env.local
   openssl rand -hex 32
   ```

   Put the generated value in `MT4_BRIDGE_TOKEN`. Keep `.env.local` private and never commit it.

3. Start the local scanner:

   ```bash
   npm run dev
   ```

   Open `http://127.0.0.1:3000`. The bridge monitor is at `http://127.0.0.1:3000/bridge`.

## Connect a broker without a public API (MT4 / MT5 bridge)

The broker terminal is used only as a quote adapter. The main scanner and dashboard remain in this repository.

1. Keep the scanner running on the same computer as the terminal, or use a trusted private network. Do not expose the bridge endpoint to the public internet without a secure private tunnel and firewall.
2. In MT4, open `mt4/KelnixQuoteBridge.mq4` in MetaEditor, compile it, and attach the Expert Advisor to a chart for each symbol you want to observe.
3. In MT5, open `mt5/KelnixQuoteBridge.mq5` in MetaEditor, compile it, and attach it to a chart for each symbol you want to observe.
4. In the EA inputs, set:
   - `BridgeUrl` to `http://127.0.0.1:3000/api/bridge/quotes/batch` when terminal and scanner run on the same machine.
   - `HeartbeatUrl` to `http://127.0.0.1:3000/api/connectors/heartbeat` (use the scanner's private LAN address if the terminal is on another computer).
   - `BridgeToken` to the exact `MT4_BRIDGE_TOKEN` from `.env.local`.
   - `BrokerLabel` to a unique label, e.g. `TemplerFX-Demo`.
5. In the terminal, open Tools → Options → Expert Advisors and enable **Allow WebRequest for listed URL**. Add the scanner origin, e.g. `http://127.0.0.1:3000`.
6. Open `/bridge` and confirm that quotes arrive and remain fresh.

The current EA records each delivered `OnTick` event into a bounded 5,000-observation ring buffer and flushes batches (default 100 observations) every 250 ms to `POST /api/bridge/quotes/batch`. If the buffer fills, the oldest observations are dropped and the EA logs the drop count. This is substantially better than timer-only snapshots, but it is not guaranteed lossless tick capture: MQL event handlers are serialized and synchronous `WebRequest` calls can temporarily block tick processing. MT4 provider timestamps have only second-level precision; MT5 uses millisecond timestamps. The server timestamps receipt of each batch, so observations in one batch share a collector receive time. Compile and test each EA in MetaEditor and on a demo terminal before relying on it. Attach one EA instance per chart/symbol. Use a distinct `BrokerLabel` for each broker/account. If MT4/MT5 runs on another computer, replace 127.0.0.1 with the scanner computer's private LAN address and allow that origin in the terminal. The scanner must be reachable from that computer. Attach one EA instance per chart/symbol. Use a distinct `BrokerLabel` for each broker/account. If MT4/MT5 runs on another computer, replace 127.0.0.1 with the scanner computer's private LAN address and allow that origin in the terminal. The scanner must be reachable from that computer.

### Bridge endpoint

- `POST /api/bridge/quotes`: accepts one JSON tick with `broker`, `symbol`, `bid`, `ask`, and optional `brokerTimeMs`. Requires `Authorization: Bearer <MT4_BRIDGE_TOKEN>`.
- `POST /api/bridge/quotes/batch`: accepts `{ broker, quotes: [{ symbol, bid, ask, brokerTimeMs? }] }`, with 1–500 observations per request. It uses the same bridge token and validates each observation. The MT4/MT5 EAs use this endpoint.
- `GET /api/bridge/quotes`: returns the latest quote per broker and pair, its server receive time, age and freshness flag.

### Persistent PostgreSQL storage

For a multi-broker installation that may run more than one app instance, configure PostgreSQL. When `DATABASE_URL` is set, PostgreSQL becomes the source of truth for append-only tick history, latest quotes, connector quote-health counters and adapter heartbeats. This avoids relying on a process-local latest-quote cache for API reads.

**Local PostgreSQL on Kali/Linux with Docker Compose**

1. Install Docker Engine and the Docker Compose plugin if they are not already installed.
2. Copy the example environment file and generate a local database password:
   ```bash
   cp .env.example .env
   openssl rand -hex 24
   ```
   Put the generated value in `POSTGRES_PASSWORD` inside `.env`.
3. Start the database:
   ```bash
   docker compose up -d postgres
   ```
4. Create the Next.js environment file:
   ```bash
   cp .env.example .env.local
   ```
   Set `DATABASE_URL=postgresql://kelnix:<same-hex-password>@127.0.0.1:5432/kelnix_market` in `.env.local`. Keep `DATABASE_SSL` blank for this local container.
5. Start Kelnix with `npm run dev`. The app creates its tables on first write.

The Compose database is bound to localhost and stores its data in the named `kelnix_market_data` volume. Back it up; removing the volume destroys the stored data. If port 5432 is already in use, change the host-side port in `compose.yaml` and update `DATABASE_URL`.

**Managed PostgreSQL**

1. Create a PostgreSQL database with a managed provider.
2. Put its connection string in `.env.local` as `DATABASE_URL`. Set `DATABASE_SSL=require` only when your provider requires TLS; set `DATABASE_POOL_MAX` to a value appropriate for your provider's connection limit.
3. Restart Kelnix. The app creates the required tables and indexes on first write. The equivalent schema is included in `db/schema.sql`.
4. Use `GET /api/connectors/health` with the AI-agent bearer token to inspect per-adapter/per-broker quote status and heartbeat status.

The PostgreSQL tables are `market_ticks` (append-only observations), `latest_quotes` (one latest row per broker/instrument), `connector_health` (last quote time and cumulative count) and `connector_heartbeats` (last adapter process heartbeat). Quote batches are written in a database transaction. Keep a database backup and configure retention/partitioning for high-volume feeds; this initial schema does not automatically delete old ticks.

If `DATABASE_URL` is blank, Kelnix uses the local `TICK_DATA_DIR/ticks.jsonl` fallback. That fallback is useful for a single Kali/Linux installation, but it is not a multi-instance database and does not share health state between app processes. Do not assume that a serverless/ephemeral filesystem is persistent.

## Deriv and OANDA setup

1. Copy `.env.example` to `.env.local`.
2. Add your OANDA practice account ID and API token to the server-side variables.
3. Deriv public market data does not require an account token.
4. Run `npm install` and `npm run dev`.

Never commit API tokens or bridge secrets. Use local environment variables for local development and a suitable secret manager for hosted deployments.

## Multi-broker connector architecture

The bridge is not limited to two brokers. Each terminal or data adapter sends quotes with its own `broker` label. The ingestion endpoint stores the latest quote by broker and normalized instrument, so you can attach as many supported MT4/MT5 broker terminals as your computer and network can reliably handle. Use a unique label for every broker/account (for example, `TemplerFX-Demo`, `BrokerB-Demo`, `BrokerC-Demo`). Attach an EA to each symbol chart. The `/bridge` monitor lists all received broker feeds. The AI market snapshot uses the same in-process store, so on a single persistent Node process it sees OANDA and MT4/MT5 bid/ask observations alongside indicative Deriv ticks.

The intended connector model is extensible:
- Direct broker REST/WebSocket API connector when the broker provides one.
- MT4 Expert Advisor adapter for brokers that provide MT4 but no public developer API.
- MT5 Expert Advisor adapter for brokers that provide MT5 but no public developer API.
- cTrader uses the local sidecar in `ctrader/` and the same normalized quote ingestion contract. Other adapters can implement broker-specific APIs as needed. Broker-specific symbol aliases and contract specifications should be configured per adapter; never assume identical symbols imply identical contract terms.

## cTrader Open API quote adapter

A separate local Python sidecar now connects to cTrader through Spotware's maintained `ctrader-open-api` SDK and forwards read-only spot quotes into the same Kelnix connector ingestion endpoint. It does not place, modify, or close orders.

### Setup

1. Register a cTrader Open API application in the [official Open API portal](https://openapi.ctrader.com/). Add the exact redirect URI to the application and wait for Spotware approval.
2. Set the cTrader values in `.env.local` (see `.env.example`): `CTRADER_CLIENT_ID`, `CTRADER_CLIENT_SECRET`, `CTRADER_REDIRECT_URI`, `CTRADER_ENV=demo`, `CTRADER_BROKER_LABEL`, and `CTRADER_SYMBOLS`. Set `CONNECTOR_INGEST_TOKEN` to a separate long random secret; the Kelnix server must use the same value.
3. Start the Kelnix app in one terminal. In another terminal, install the sidecar dependencies:

   ```bash
   python3 -m venv .venv-ctrader
   .venv-ctrader/bin/pip install -r ctrader/requirements.txt
   ```

4. Load the environment and start the adapter:

   ```bash
   set -a
   source .env.local
   set +a
   .venv-ctrader/bin/python ctrader/kelnix_ctrader_quotes.py
   ```

5. If `CTRADER_ACCESS_TOKEN` is blank, the script prints an authorization URL using the **accounts-only** OAuth scope. Open it, approve access, and paste the authorization code when prompted. The script then discovers the accounts authorized for that token; if there is more than one, choose the intended account ID. The token remains in process memory for that run. To avoid authorizing again after a restart, store a valid accounts-only access token securely in `CTRADER_ACCESS_TOKEN`.
6. `CTRADER_SYMBOLS` is a comma-separated allowlist of cTrader symbol names (default: `EURUSD,GBPUSD,USDJPY,XAUUSD`). The adapter resolves the account's symbol IDs, retrieves full symbol specifications to obtain price precision, subscribes to spot events, and forwards valid bid/ask updates to `CONNECTOR_INGEST_URL`. Add broker-specific aliases to `BROKER_SYMBOL_MAPPINGS_JSON` where needed.

Start with a demo account. The cTrader sidecar is a long-running local process, separate from the Next.js server; it must remain running to collect quotes. It sends a separate authenticated process heartbeat to the health endpoint using `CONNECTOR_HEARTBEAT_URL`. It buffers up to 10,000 observations, flushes batches of up to 100 every 250 ms, and retries failed batches with a short backoff. If the queue fills, oldest pending observations are dropped and logged; a process shutdown also loses any not-yet-forwarded observations. This is bounded best-effort collection, not guaranteed lossless tick capture. The server and sidecar may run on separate machines if the ingestion URL is reachable and protected by TLS/private networking. Keep app secrets and access tokens out of source control and logs. The adapter has not yet been validated against your own cTrader account, and its first live-feed test remains outstanding.

## Broker-specific symbol mapping

Broker symbol names are not reliable identifiers by themselves. One broker may publish `EURUSD.a`, another `EURUSD`, and a third may use a custom alias. Configure explicit aliases in the server-side `BROKER_SYMBOL_MAPPINGS_JSON` environment variable (also shown in `.env.example`). Example:

```json
[
  {
    "broker": "BrokerA-Demo",
    "adapterId": "mt5-bridge",
    "symbol": "EURUSD.a",
    "instrument": "EUR/USD"
  },
  {
    "broker": "BrokerB-Demo",
    "symbol": "GOLDmicro",
    "instrument": "XAU/USD"
  },
  {
    "symbol": "US30.cash",
    "instrument": "US30"
  }
]
```

Rules match the normalized broker label, optional adapter ID, and symbol. Exact broker+adapter rules take precedence over broker-only or adapter-only rules, followed by global symbol rules. The fallback only converts a six-letter FX code such as `EURUSD` to `EUR/USD`; other symbols remain sanitized labels. Restart the app after changing the environment variable.

**Important:** symbol mapping identifies a naming relationship only. It does not establish equivalent contract size, tick value, pip value, quote precision, trading hours, liquidity, margin, or execution conditions. Those instrument specifications must be verified separately for each broker before calculating comparable costs or considering any trading decision. Do not map two instruments to the same canonical name unless they represent the same underlying instrument.

The bridge normalizes common FX pairs and recognizes common symbol prefixes/suffixes. It also preserves other terminal instruments (indices, metals, energies, crypto and CFDs) using a sanitized symbol label. Different broker aliases for the same underlying instrument still need an explicit per-adapter mapping; identical labels do not guarantee identical contract specifications. With PostgreSQL configured, latest quotes and tick history are shared across app instances. Without PostgreSQL, the JSONL journal preserves historical observations and the app reconstructs latest quotes after restart, but that fallback remains a single-instance local store.

## Universal broker connector framework

Kelnix is designed around adapters rather than a fixed list of brokers. The same normalized quote contract allows broker-specific integrations to be added without changing the analysis engine.

- `GET /api/connectors` returns the connector catalog, implementation status and requirements. A `planned` entry is not a working adapter.
- `GET /api/connectors/health` (AI-agent token) returns quote freshness and process heartbeat status by adapter and broker. Quote states are `active` (up to 5 seconds), `delayed` (up to 30 seconds), `stale` (up to 2 minutes), and `silent` (older than 2 minutes). A quiet market or inactive symbol can also cause a feed to appear silent; it is not proof that a connection is broken.
- `POST /api/connectors/heartbeat` accepts `{ adapterId, broker }`. MT4/MT5 EAs authenticate it with their existing `MT4_BRIDGE_TOKEN`; other adapters authenticate with `CONNECTOR_INGEST_TOKEN`. MT4/MT5 EAs send a heartbeat every 15 seconds; the cTrader sidecar sends one alongside its protocol heartbeat.
- `POST /api/connectors/quotes` is the generic single-quote ingestion contract for future adapters. It accepts `adapterId`, `broker`, `symbol`, `bid`, `ask`, and optional `brokerTimeMs`, authenticated with `CONNECTOR_INGEST_TOKEN`.
- `POST /api/connectors/quotes/batch` accepts 1–500 observations per request using `{ adapterId, broker, quotes: [{ symbol, bid, ask, brokerTimeMs? }] }`. Each row is validated independently and the response reports accepted/rejected rows. Use bounded batches and retry carefully after storage errors.
- Existing MT4/MT5 bridges remain supported and retain their existing `MT4_BRIDGE_TOKEN` authentication.
- New adapters should implement the contract in `lib/connectors/types.ts`, declare their capabilities in `lib/connectors/registry.ts`, translate broker-specific symbols and timestamps, and submit normalized observations to the ingestion endpoint.

### Connectivity strategy and realistic limits

| Broker/platform access | Kelnix connection method | Current status |
| --- | --- | --- |
| MT4 broker, even without public API | Kelnix MT4 Expert Advisor | Available |
| MT5 broker, even without public API | Kelnix MT5 Expert Advisor | Available |
| OANDA API | Native REST connector | Available |
| Deriv public prices | WebSocket feed | Available; indicative only |
| cTrader | Spotware OpenApiPy sidecar, accounts-only OAuth, live spot subscriptions | Available; account setup and live validation required |
| FIX-enabled broker | FIX market-data session | Requires broker entitlement and credentials |
| Other REST/WebSocket broker | Custom native adapter | Planned |
| Desktop platform without API | Approved terminal plugin/UI adapter | Planned |

A broker does not need to publish a public API if it exposes a supported terminal such as MT4/MT5. For other platforms, we need a permitted integration surface: official API, FIX session, plugin/SDK, or a user-authorized local interface. We will not bypass authentication, scrape passwords, defeat platform protections, or promise connectivity where a broker exposes no lawful/technical access path.

The generic ingestion endpoint is an adapter boundary, not proof that every catalog entry is implemented. Each adapter must be configured and tested against its broker/platform before its data is relied upon. Quote ingestion remains read-only; no order-placement interface is included.

## AI agent integration (read-only)

The scanner exposes a small authenticated REST interface for an external AI agent to inspect normalized market data from OANDA, Deriv public ticks and MT4/MT5 bridge feeds. It does not execute trades.

1. Generate a separate secret and set `AI_AGENT_TOKEN` in `.env.local`. Do not reuse the MT4 bridge token.
2. Restart the app.
3. Give the agent the base URL and token through its secure secret manager (never paste secrets into prompts or commit them).
4. Available endpoints:
   - `GET /api/agent/market-snapshot` — latest broker quotes, quote ages, freshness and explicit read-only safety metadata.
   - `GET /api/agent/analyze?maxAgeMs=5000` — pairwise bid/ask comparisons across all currently fresh executable bid/ask sources (OANDA and MT4/MT5). Indicative Deriv public ticks are deliberately excluded from executable comparisons.
   - `GET /api/agent/history?limit=1000&pair=EUR/USD` — recent persisted observations; supports `sinceMs`, `untilMs`, `broker`, `pair`, `adapterId`, and `limit` filters.
   - `GET /api/agent/latency?hours=24` — observed quote inter-arrival cadence and broker-clock offset summaries by adapter/feed.
   - `GET /api/connectors/health` — persistent quote freshness and last process heartbeat by adapter and broker.
   - `GET /api/agent/research?hours=24&maxSkewMs=250` — historical nearest-time cross-broker comparisons, aligned sample counts, positive gross-difference frequency, maximum observed difference, and timestamp skew.
5. Send `Authorization: Bearer <AI_AGENT_TOKEN>` with each request.

Example:
```bash
curl -H "Authorization: Bearer $AI_AGENT_TOKEN" \
  http://127.0.0.1:3000/api/agent/market-snapshot

curl -H "Authorization: Bearer $AI_AGENT_TOKEN" \
  "http://127.0.0.1:3000/api/agent/analyze?maxAgeMs=5000"
```

An AI agent can use these read-only endpoints as tools to summarize feed health, compare observations, flag stale or asynchronous quotes, retrieve historical observations, and produce research reports. It must not describe gross quote differences as guaranteed profit or place orders. OANDA pricing is written into the shared quote store by its server-side connector. Deriv public ticks are forwarded from the browser into the store as indicative observations; they appear in snapshots but are never treated as executable bid/ask quotes. MT4/MT5 quotes are tagged as bid/ask observations. With PostgreSQL configured, latest quotes and tick history are shared across app instances. With the JSONL fallback, the latest-quote cache and health counters remain process-local and the journal is intended for one local app process. The journal records OANDA, MT4/MT5, cTrader and Deriv indicative observations. Repeated identical observations with the same provider timestamp are deduplicated within the running process. Deriv indicative prices are excluded from executable bid/ask research. The research endpoint matches observations by collector receive time and a configurable skew limit; its nearest-neighbour samples may reuse a quote and are not statistically independent. True one-way latency still requires synchronized clocks and a measured clock offset. The latency endpoint reports collector inter-arrival cadence and receive-minus-broker-clock values only; it deliberately does not label these as network latency. Agent audit logs remain subsequent development work.

## Research cautions

- A displayed price difference is not proof of an arbitrage opportunity.
- Compare executable bid/ask prices, quote age, symbol specifications, spreads, commissions, swaps, liquidity, slippage and order rejection rates.
- MT4/MT5 terminal timestamps are not automatically synchronized with server receive timestamps. The bridge records both where available; calibrate clocks before drawing latency conclusions.
- The bridge only forwards quotes. It does not submit orders.
- Start with demo accounts and collect enough observations before evaluating any execution strategy.

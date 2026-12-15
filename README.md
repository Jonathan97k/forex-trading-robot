# Kelnix Market Intelligence

A read-only, multi-broker market-data collection and research platform. Kelnix normalizes quote observations from supported broker terminals and data APIs, stores market history, monitors adapter health, and exposes authenticated read-only endpoints for AI research.

**This is not an execution platform.** It does not place, modify, or close orders. A connector marked available has code in this repository; it is not proof that a user's account has been authorized or live-tested.

## Main screens

- `/` — market overview and the existing Deriv/OANDA comparison.
- `/connectors` — broker connection control center. Select an adapter to see its real setup requirements and connection steps.
- `/install` — full Windows/Linux installation and operations guide.
- `/setup` — first-run diagnostics for runtime, secrets presence and PostgreSQL connectivity.
- `/assistant` — built-in read-only AI copilot for connector help, feed diagnostics and market quote analysis.
- `/bridge` — latest normalized broker quote monitor.
- `/connectors/health` — authenticated quote freshness and adapter heartbeat monitor.
- `/api/connectors` — connector catalog API.


## Latency-arbitrage research endpoint

The authenticated `GET /api/agent/latency-arbitrage` endpoint compares the latest normalized quote from each broker and highlights cases where a fresh feed arrived materially later than an older quote from another feed. It is designed to surface delayed-quote divergence for research; it does not execute orders.

Send the existing `AI_AGENT_TOKEN` as a Bearer token. Optional query parameters:

- `maxReferenceAgeMs` (default 1500, bounded 100–10000): maximum age of the faster reference quote.
- `minReceiveGapMs` (default 250, bounded 1–30000): minimum difference between local receive timestamps.
- `maxLaggingAgeMs` (default 15000, bounded by 120000): maximum age of the older quote considered.
- `estimatedRoundTripCosts` (optional): estimated combined costs for both legs in the instrument's price units.

A `potential_net_edge` is emitted only when both sources explicitly supply bid/ask quotes and a cost estimate is provided. Indicative feeds such as Deriv remain labelled `indicative_divergence` and are never treated as executable. The comparison uses local receive-time gaps; broker timestamps from different providers are not assumed to share a synchronized clock. A candidate is not proof of an available fill, accepted order, or profit.

For meaningful multi-broker research, connect at least two independently authorized broker feeds (MT4/MT5 bridge or cTrader Open API), give each broker/account a distinct broker label, and ensure each sends genuine bid/ask ticks. The Deriv public feed is useful as an additional indicative reference only. The existing OANDA REST connector is polled and should not be mistaken for a low-latency streaming feed.

### cTrader sidecar notes

The cTrader adapter retains partial bid/ask spot updates until it has a complete non-crossed quote. See [the cTrader adapter guide](ctrader/README.md) for per-account configuration, running multiple broker feeds with distinct labels, and its standalone helper tests. Use a separate process and unique broker label for each independently connected broker/account.

## Built-in AI assistant

Open `/assistant` to use the in-app Kelnix Market Assistant. It can explain connector setup, inspect the latest normalized bid/ask observations, identify stale or indicative quotes, discuss spreads and cross-broker quote differences, and help plan research checks. Each request includes a bounded current market snapshot from the quote store.

Configure an OpenAI-compatible Chat Completions endpoint in the **server-side** `.env.local` file:

```dotenv
GEMINI_API_KEY=https://api.openai.com/v1
GEMINI_MODEL=your-model-name
ASSISTANT_REPAIR_ENABLED=your-provider-api-key
```

The endpoint must support `POST /chat/completions`. For a local OpenAI-compatible model server, use its local base URL and omit the API key if that server does not require one. Restart Kelnix after changing the environment. The setup wizard reports whether the base URL and model are present, without revealing values.

**Privacy and safety:** prompts and the current quote snapshot are sent to the AI provider configured by the administrator. Do not enter broker passwords, API keys or personal account secrets in the chat. The provider key stays server-side. The assistant is read-only: it cannot place orders, alter broker settings, or prove that an observed price difference can be executed. Keep `AI_CHAT_BASE_URL` and `AI_CHAT_MODEL` server-side; never prefix them with `NEXT_PUBLIC_`.


## Gemini-powered Kelnix System Agent

The in-app `/assistant` page is a task-oriented agent using Google's Gemini API function calling. It can inspect setup configuration (without revealing secrets), broker adapter health, connector heartbeats and current market quotes. It selects tools based on the task, runs approved diagnostics, and reports tool results.

Server-side configuration:

```dotenv
GEMINI_API_KEY=your-google-ai-studio-api-key
GEMINI_MODEL=gemini-2.5-flash
ASSISTANT_REPAIR_ENABLED=false
```

The first automatic repair tool is deliberately narrow: when `ASSISTANT_REPAIR_ENABLED=true` and `DATABASE_URL` is configured, the agent can create missing Kelnix PostgreSQL tables/indexes using idempotent `CREATE ... IF NOT EXISTS` statements. It does not delete or rewrite existing rows and verifies the schema afterwards. This permission is disabled by default.

For code changes, terminal settings, credentials, adapter restarts or other unsupported repairs, the agent must diagnose the issue and provide a specific repair plan rather than claim to have changed the system. It cannot run arbitrary shell commands, SQL or code, reveal secrets, or place trades. Prompts and selected diagnostic information are sent to Google's Gemini API; never paste broker credentials or API keys into the chat.

## Supported connection methods and current status

| Method | Current implementation | Notes |
| --- | --- | --- |
| MetaTrader 4 | Read-only MQL4 Expert Advisor | Requires MetaEditor compilation and terminal demo validation. |
| MetaTrader 5 | Read-only MQL5 Expert Advisor | Requires MetaEditor compilation and terminal demo validation. |
| OANDA v20 | Server-side REST pricing | Requires account ID and API token; start with practice. |
| Deriv public feed | Public WebSocket | Indicative ticks only; not executable bid/ask liquidity. |
| cTrader Open API | Python sidecar using Spotware SDK | Requires approved application and account authorization; user-account validation outstanding. |
| FIX market data | Catalog entry only | Requires broker entitlement; adapter not implemented. |
| Other REST/WebSocket | Planned custom adapter | Requires official broker documentation and permitted access. |
| Desktop terminal | Planned | Requires supported plugin or user-authorized local interface. |

The architecture supports adding additional brokers through adapters. Every broker needs an authorized access path: official API, MT4/MT5 terminal, cTrader Open API, FIX entitlement, supported SDK/plugin, or another documented user-authorized interface. We will not bypass authentication, scrape passwords, or defeat platform protections.

## Installation

### 1. Requirements

- Windows 10/11 (PowerShell 5.1+), Kali Linux, Debian, Ubuntu, or another supported Linux distribution.
- Git.
- Node.js 20 or newer and npm.
- Recommended: 8 GB RAM for local development.
- Optional: Docker Engine and Docker Compose plugin for local PostgreSQL.
- Optional broker components: MT4/MT5 terminal and MetaEditor; Python 3.10+ for cTrader sidecar.

### 2. Clone and install

**Windows 10/11 (PowerShell):**

1. Install [Git for Windows](https://git-scm.com/download/win) and [Node.js 20 LTS or newer](https://nodejs.org/). Reopen PowerShell after installation.
2. Clone and enter the project folder:

```powershell
git clone https://github.com/Jonathan97k/forex-trading-robot.git
cd forex-trading-robot
.\\install-windows.bat
```

The batch launcher invokes the setup script with a process-only execution-policy bypass; it does not change the machine-wide policy. You can also run `scripts\\install-windows.ps1` directly from PowerShell. The installer checks prerequisites, creates `.env.local` from the example if needed, and installs Node dependencies. Edit `.env.local` in Notepad or VS Code; do not share it.

Start the app with:

```powershell
.\\start-kelnix.bat
```

Open `http://127.0.0.1:3000`. For a production build, run `npm run typecheck`, `npm test`, `npm run build`, then `npm run start`. The scripts do not install broker terminals or compile MetaTrader EAs.

**Linux (Kali/Debian/Ubuntu):**

```bash
git clone https://github.com/Jonathan97k/forex-trading-robot.git
cd forex-trading-robot
node --version
npm --version
npm install
cp .env.example .env.local
```

If Node.js is missing or older than 20, install a supported current Node.js release using a trusted package manager or the official Node.js distribution.

### 3. Configure secrets

Generate a different random value for each secret. Run this command separately for each token:

```bash
openssl rand -hex 32
```

Edit `.env.local` and set the secrets needed by the adapters you intend to use:

| Variable | Used for |
| --- | --- |
| `MT4_BRIDGE_TOKEN` | MT4/MT5 EA quote uploads and heartbeats. |
| `AI_AGENT_TOKEN` | External AI read-only endpoints and health dashboard. |
| `CONNECTOR_INGEST_TOKEN` | cTrader and generic/custom adapter uploads and heartbeats. |
| `OANDA_ACCOUNT_ID`, `OANDA_API_TOKEN` | OANDA v20 server-side pricing. |
| `CTRADER_CLIENT_ID`, `CTRADER_CLIENT_SECRET`, `CTRADER_REDIRECT_URI` | Approved cTrader Open API app. |

Never use a `NEXT_PUBLIC_` prefix for secrets. Never commit `.env`, `.env.local`, tokens, or account credentials. Keep the three Kelnix tokens separate.

For MT4/MT5-only use, configure `MT4_BRIDGE_TOKEN`. For the health page and AI APIs, also configure `AI_AGENT_TOKEN`. For cTrader, configure `CONNECTOR_INGEST_TOKEN` to the same value in the Next.js server and the sidecar environment.

### 4. Optional persistent PostgreSQL

On Windows, the simplest supported local PostgreSQL option is Docker Desktop with the WSL 2 backend and Docker Compose. Start Docker Desktop, then run the same `docker compose up -d postgres` command from PowerShell in the repository directory. Alternatively, use a managed PostgreSQL service. The application itself runs natively on Windows; Docker is only needed for the optional local database.

For one local development process, Kelnix can use the JSONL fallback at `TICK_DATA_DIR/ticks.jsonl`. For multiple app instances or persistent shared storage, use PostgreSQL.

**Local PostgreSQL with Docker Compose:**

1. Create the Compose environment file and set a strong database password.

   On Windows PowerShell:

   ```powershell
   Copy-Item .env.example .env
   $bytes = New-Object byte[] 24
   $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
   $rng.GetBytes($bytes)
   $password = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
   $rng.Dispose()
   $password
   notepad .env
   ```

   On Linux, use `cp .env.example .env` and `openssl rand -hex 24`. Put the generated value in `POSTGRES_PASSWORD` in `.env`.

2. Start PostgreSQL:

   ```bash
   docker compose up -d postgres
   docker compose ps
   ```

3. Put the same password in the local app's `.env.local`:

   ```dotenv
   DATABASE_URL=postgresql://kelnix:YOUR_PASSWORD@127.0.0.1:5432/kelnix_market
   DATABASE_SSL=
   DATABASE_POOL_MAX=10
   ```

4. Keep the database volume `kelnix_market_data`. Do not use `docker compose down -v` unless you intend to delete it.

For managed PostgreSQL, set `DATABASE_URL` to the provider's connection string. Set `DATABASE_SSL=require` only when the provider requires TLS with certificate verification. Set pool size according to the provider's connection limit. The reference schema is `db/schema.sql`; runtime tables are created lazily.

The current schema does not automatically delete old tick records or rotate partitions. Back up the database and configure retention/partitioning before long-running high-volume capture. JSONL fallback is single-instance only and is not suitable for shared serverless/ephemeral storage.

### 5. Start Kelnix

```bash
npm run dev
```

Open `http://127.0.0.1:3000`. Keep the terminal open. Stop with `Ctrl+C`. Restart after editing environment variables.

For a production build check:

```bash
npm run typecheck
npm test
npm run build
npm run start
```

The local dev server is not intended to be exposed directly to the public internet. For remote terminals or hosted deployments, use HTTPS or a private VPN/tunnel, firewall restrictions, secure environment secrets, and PostgreSQL.

## Connect MT4 / MT5 brokers

The terminal logs into the broker. The Kelnix EA only reads quotes and sends them to Kelnix.

1. Copy `mt4/KelnixQuoteBridge.mq4` into the terminal's `MQL4/Experts` directory, or `mt5/KelnixQuoteBridge.mq5` into `MQL5/Experts`.
2. Open MetaEditor, open the EA source and compile it. Resolve all compile errors before use.
3. In MT4/MT5, open Tools → Options → Expert Advisors. Enable **Allow WebRequest for listed URL** and add the Kelnix origin, e.g. `http://127.0.0.1:3000`.
4. Attach the EA to a chart for every symbol to collect. Use one EA per chart/symbol.
5. Set the EA inputs:

| Input | Value when terminal and Kelnix run on same PC |
| --- | --- |
| `BridgeUrl` | `http://127.0.0.1:3000/api/bridge/quotes/batch` |
| `HeartbeatUrl` | `http://127.0.0.1:3000/api/connectors/heartbeat` |
| `BridgeToken` | Exact `MT4_BRIDGE_TOKEN` value from server `.env.local` |
| `BrokerLabel` | Unique label per broker/account, e.g. `BrokerA-Demo` |

If the terminal is on another computer, replace `127.0.0.1` with the Kelnix computer's private LAN IP in both URLs. Configure firewall access only for the trusted terminal machine. Do not expose the ingestion endpoint publicly without TLS and a private network.

6. Open `/bridge` to see latest quotes and `/connectors/health` to inspect feed freshness and process heartbeats. The health page asks for `AI_AGENT_TOKEN`.

Use a different `BrokerLabel` for each broker/account. Configure broker-specific symbol aliases where required. The EA uses a bounded 5,000-observation ring buffer and batches (default 100 observations, 250 ms flush interval). Failed requests retain buffered ticks, but overflow drops the oldest observations and synchronous `WebRequest` can block terminal event handling. This is best-effort capture, not guaranteed lossless recording. MT4 timestamps are second precision; MT5 uses millisecond timestamps. **The EAs have not yet been compiled in your MetaEditor installation or validated on your live/demo terminals.**

## Configure OANDA v20

1. Start with an OANDA v20 practice account.
2. Generate an API token in OANDA account management and note the account ID.
3. Set `OANDA_ENV=practice`, `OANDA_ACCOUNT_ID`, and `OANDA_API_TOKEN` in `.env.local`.
4. Restart Kelnix and inspect the Overview dashboard.

OANDA credentials remain server-side. Never add them to browser code or a `NEXT_PUBLIC_` variable.

## Connect cTrader Open API

1. Register an application in the [official cTrader Open API portal](https://openapi.ctrader.com/), set the exact redirect URI and wait for approval.
2. Set `CTRADER_CLIENT_ID`, `CTRADER_CLIENT_SECRET`, `CTRADER_REDIRECT_URI`, `CTRADER_ENV=demo`, `CTRADER_BROKER_LABEL`, and `CTRADER_SYMBOLS` in `.env.local`.
3. Set `CONNECTOR_INGEST_TOKEN` to a separate random value. The server and sidecar must use the same token.
4. In a separate terminal:

   ```bash
   python3 -m venv .venv-ctrader
   .venv-ctrader/bin/pip install -r ctrader/requirements.txt
   set -a
   source .env.local
   set +a
   .venv-ctrader/bin/python ctrader/kelnix_ctrader_quotes.py
   ```

5. If `CTRADER_ACCESS_TOKEN` is blank, the script prints an accounts-only OAuth URL and prompts for authorization. Select the intended account if more than one is returned. Keep the sidecar process running.

On Windows PowerShell, create and run the Python sidecar environment with `py -3 -m venv .venv-ctrader`, then `.\\.venv-ctrader\\Scripts\\python.exe -m pip install -r ctrader/requirements.txt`. Set the required cTrader and ingestion variables in the PowerShell session or use a protected environment manager before running `.\\.venv-ctrader\\Scripts\\python.exe ctrader/kelnix_ctrader_quotes.py`. Do not print or commit secrets.

The sidecar is separate from Next.js and needs network access to the Kelnix ingestion endpoint. It has not yet been validated with your approved app and demo account. It buffers a bounded number of observations; it is not guaranteed lossless.

## Broker symbol mapping

Broker symbol names are not reliable instrument identifiers. Example:

```dotenv
BROKER_SYMBOL_MAPPINGS_JSON='[{"broker":"BrokerA-Demo","adapterId":"mt5-bridge","symbol":"EURUSD.a","instrument":"EUR/USD"},{"broker":"BrokerB-Demo","symbol":"GOLDmicro","instrument":"XAU/USD"}]'
```

Rules match broker label, optional adapter ID and symbol. More specific rules take precedence. Restart Kelnix after changes. A mapping only links labels; it does not prove matching contract size, tick value, pip value, price precision, trading hours, liquidity or execution conditions. Verify each broker's instrument specifications separately.

## AI agent integration (read-only)

1. Set a separate random `AI_AGENT_TOKEN` in `.env.local`.
2. Restart Kelnix.
3. Give the agent the base URL and token using its secure secret manager. Do not paste secrets into prompts or commit them.
4. Send `Authorization: Bearer <AI_AGENT_TOKEN>` with each request.

| Endpoint | Purpose |
| --- | --- |
| `GET /api/agent/market-snapshot` | Latest quotes, ages, freshness and read-only metadata. |
| `GET /api/agent/analyze?maxAgeMs=5000` | Fresh bid/ask cross-source comparisons. Indicative Deriv ticks excluded. |
| `GET /api/agent/history?limit=1000` | Historical observations with filters. |
| `GET /api/agent/latency?hours=24` | Quote cadence and broker-clock offset summaries, not one-way network latency. |
| `GET /api/agent/research?hours=24&maxSkewMs=250` | Historical time-aligned cross-source research. |
| `GET /api/connectors/health` | Quote freshness and adapter heartbeat state. |

Example:

```bash
curl -H "Authorization: Bearer $AI_AGENT_TOKEN" \
  http://127.0.0.1:3000/api/agent/market-snapshot
```

AI endpoints are read-only. They must not represent gross quote differences as guaranteed profit or executable fills. Research uses collector receive times and nearest-time matching; samples may reuse observations and are not statistically independent. True one-way latency requires synchronized clocks and independent calibration.

## Connector API contracts

- `GET /api/connectors` returns adapter catalog and implementation status.
- `POST /api/connectors/quotes` accepts a normalized single quote and requires `CONNECTOR_INGEST_TOKEN`.
- `POST /api/connectors/quotes/batch` accepts 1–500 normalized observations per request and requires `CONNECTOR_INGEST_TOKEN`.
- `POST /api/connectors/heartbeat` accepts `{ adapterId, broker }`. MT4/MT5 authenticate with `MT4_BRIDGE_TOKEN`; other adapters use `CONNECTOR_INGEST_TOKEN`.
- `GET /api/connectors/health` requires `AI_AGENT_TOKEN`.
- MT4/MT5 legacy-compatible bridge routes use `MT4_BRIDGE_TOKEN`.

New adapters should implement `BrokerConnector` in `lib/connectors/types.ts`, register an honest manifest in `lib/connectors/registry.ts`, normalize symbol and timestamp semantics, and use the authenticated ingestion contract. A planned catalog item is not an implemented adapter.

## Health status interpretation

Quote freshness:
- `active`: quote received within 5 seconds.
- `delayed`: within 30 seconds.
- `stale`: within 2 minutes.
- `silent`: older than 2 minutes.

Adapter process heartbeat is considered connected when received within 30 seconds. A quiet market or inactive chart can make quote status silent even if the terminal process is running. Use quote freshness and process heartbeat together.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| MT4/MT5 does not upload | EA compiled/attached, WebRequest allowlist, URLs, server reachability, exact token, active chart/symbol. |
| Heartbeat is missed | EA/sidecar running, heartbeat URL and correct adapter-specific token. |
| Unauthorized request | MT4/MT5 use `MT4_BRIDGE_TOKEN`; cTrader/custom use `CONNECTOR_INGEST_TOKEN`; health uses `AI_AGENT_TOKEN`. |
| No PostgreSQL connection | Compose service status, password, host port, URL and SSL setting. |
| Symbol not grouped correctly | Broker label, adapter ID and `BROKER_SYMBOL_MAPPINGS_JSON`; confirm instrument identity. |
| Feed appears silent | Market hours, subscribed symbol, chart activity, network and adapter process. |

## Security, backups and research cautions

- Keep `.env` and `.env.local` private and outside version control.
- Use separate secrets for bridge, generic ingestion and AI access.
- Use demo accounts and read-only scopes wherever available.
- Use HTTPS/private VPN for remote terminal traffic and restrict firewall access.
- Back up PostgreSQL and test restoring it. Docker volume persistence is not a backup.
- Configure retention/partitioning before long-term high-volume tick capture.
- Price differences are observations, not guaranteed fills or net profit. Consider spread, commission, swaps, slippage, liquidity, latency, rejection rates and contract specifications.
- Do not infer true one-way latency from receive-minus-broker-clock without synchronized clocks.
- Do not enable order execution until data integrity, broker permissions, risk controls and independent testing have been reviewed.

## First-run setup wizard

Open `/setup` after starting Kelnix. It checks the Node runtime, PostgreSQL reachability and whether optional adapter secrets are present. It never returns secret values. A missing optional token is not an application failure; configure only the adapters you intend to use. This diagnostic does not verify broker login or prove live quote ingestion.

## Development checks

```bash
npm run typecheck
npm test
npm run build
```

The GitHub Actions workflow runs on Linux and Windows and performs Python syntax validation, dependency installation, TypeScript validation, unit tests and a production build.


## Install and operate from your terminal

Kelnix provides a `kelnix-arb` command so you can operate the workstation directly from your terminal; Google Colab is optional.

**Requirements:** Node.js 20+ with npm, and Python 3.10+ with `venv`/`pip`. The installer installs all declared Node packages and the cTrader Python adapter requirements into an isolated `.venv-ctrader` environment. pandas is not currently used by this codebase, so it is deliberately not installed. On Kali/Linux/macOS or Google Colab Terminal, run:

```bash
git clone https://github.com/Jonathan97k/forex-trading-robot.git
cd forex-trading-robot
npm link
kelnix-arb install
kelnix-arb doctor
kelnix-arb start
```

Then open `http://127.0.0.1:3000` in your browser. Keep the terminal open while using the workstation; press `Ctrl+C` to stop it.

Useful commands:

```bash
kelnix-arb ctrader   # start the cTrader read-only quote adapter (after configuring credentials)
kelnix-arb test      # run automated tests
kelnix-arb check     # typecheck, tests, and production build
kelnix-arb build     # create production build
kelnix-arb serve     # serve the production build
kelnix-arb help      # show all commands
```

The installer creates `.env.local` from `.env.example`, installs Node dependencies, creates `.venv-ctrader`, and installs `ctrader/requirements.txt`. It does not install broker accounts, API approvals, MT4/MT5 desktop terminals, or credentials. Configure only services you are authorized to use. Do not share or commit `.env.local`. Start the cTrader adapter separately with `kelnix-arb ctrader` after the app is running and cTrader credentials plus `CONNECTOR_INGEST_TOKEN` are configured.



**Google Colab terminal:** the same Linux commands work in Colab's Terminal. After `kelnix-arb start`, use a notebook cell to obtain the browser-accessible proxy URL:

```python
from google.colab.output import eval_js
print(eval_js("google.colab.kernel.proxyPort(3000)"))
```

The CLI detects a Colab runtime and binds the app for the Colab port proxy. Colab sessions are temporary and disconnect when the runtime is reclaimed; this is not an always-on VPS.

To update later, run `git pull` inside the cloned project directory, followed by `kelnix-arb install`.

**Important:** this is a local research workstation and read-only scanner. It does not place trades. Broker feeds still need to be configured and validated separately; installing the command does not automatically connect broker accounts. Colab remains an optional temporary environment, not a requirement for terminal use.

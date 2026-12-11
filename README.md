# Forex Arbitrage Scanner

A read-only forex market-data research dashboard. It currently compares Deriv public ticks with OANDA v20 practice pricing and now includes an authenticated MetaTrader quote bridge for brokers that do not offer a convenient public developer API.

## Current capabilities

- Deriv public WebSocket market-data feed.
- OANDA v20 practice pricing feed (server-side token).
- MT4 quote bridge: an Expert Advisor forwards broker bid/ask observations to the scanner.
- MT5 quote bridge: an Expert Advisor forwards broker bid/ask observations to the scanner.
- Separate live bridge monitor at `/bridge`.
- Bid/ask comparison, estimated costs and an opportunity log for the existing Deriv/OANDA comparison.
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
   - `BridgeUrl` to `http://127.0.0.1:3000/api/bridge/quotes` when terminal and scanner run on the same machine.
   - `BridgeToken` to the exact `MT4_BRIDGE_TOKEN` from `.env.local`.
   - `BrokerLabel` to a unique label, e.g. `TemplerFX-Demo`.
5. In the terminal, open Tools → Options → Expert Advisors and enable **Allow WebRequest for listed URL**. Add the scanner origin, e.g. `http://127.0.0.1:3000`.
6. Open `/bridge` and confirm that quotes arrive and remain fresh.

Attach one EA instance per chart/symbol. Use a distinct `BrokerLabel` for each broker/account. If MT4/MT5 runs on another computer, replace 127.0.0.1 with the scanner computer's private LAN address and allow that origin in the terminal. The scanner must be reachable from that computer.

### Bridge endpoint

- `POST /api/bridge/quotes`: accepts a JSON tick with `broker`, `symbol`, `bid`, `ask`, and optional `brokerTimeMs`. Requires `Authorization: Bearer <MT4_BRIDGE_TOKEN>`.
- `GET /api/bridge/quotes`: returns the latest quote per broker and pair, its server receive time, age and freshness flag.

The current bridge cache is held in the Node.js process memory. It is appropriate for local research while the app process stays running; it is not durable storage and should not be treated as production infrastructure on serverless hosting. A later phase should persist tick history to SQLite/PostgreSQL and add clock-offset/transport-latency calibration.

## Deriv and OANDA setup

1. Copy `.env.example` to `.env.local`.
2. Add your OANDA practice account ID and API token to the server-side variables.
3. Deriv public market data does not require an account token.
4. Run `npm install` and `npm run dev`.

Never commit API tokens or bridge secrets. Use local environment variables for local development and a suitable secret manager for hosted deployments.

## Research cautions

- A displayed price difference is not proof of an arbitrage opportunity.
- Compare executable bid/ask prices, quote age, symbol specifications, spreads, commissions, swaps, liquidity, slippage and order rejection rates.
- MT4/MT5 terminal timestamps are not automatically synchronized with server receive timestamps. The bridge records both where available; calibrate clocks before drawing latency conclusions.
- The bridge only forwards quotes. It does not submit orders.
- Start with demo accounts and collect enough observations before evaluating any execution strategy.

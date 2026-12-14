# Run Kelnix Market Intelligence in Google Colab

This notebook starts a temporary, authenticated, **read-only research app**. It does not execute trades. Colab runtimes can disconnect or reset; this is not a VPS, always-on collector, co-location host, or low-latency execution environment.

## Start

1. Open [the notebook in Google Colab](https://colab.research.google.com/github/Jonathan97k/forex-trading-robot/blob/feat/arbitrage-opportunity-engine/colab/Kelnix_Latency_Arbitrage.ipynb).
2. Run each cell from top to bottom and wait for each cell to finish.
3. The notebook clones this feature branch, installs Node dependencies, creates a private local agent token, and starts the Next.js app.
4. Open the app URL printed by the startup cell. Inspect the dashboard and bridge pages.
5. Run the scanner cell. It asks for both commission and slippage per side. Enter realistic estimates in the instrument's quoted price units. Leave **both** blank only to inspect gross observations; in that case no net edge is calculated.

## Important: market data is not automatically connected

Starting the web app is not the same as connecting a broker feed. An empty opportunity list may mean there are no fresh, time-aligned quotes in the database; it does not prove that arbitrage is absent.

- OANDA: the notebook can read optional `OANDA_ACCOUNT_ID` and `OANDA_API_TOKEN` from Colab Secrets, but the credentials alone do not prove that a pricing stream is configured, running, or being stored. Use practice/read-only access first.
- MT4/MT5: the broker terminal and Kelnix Expert Advisor must run on a separate Windows machine. Configure that bridge to send quotes to a secure, reachable ingestion service. Colab is not an MT4/MT5 terminal.
- Deriv public ticks are indicative and are excluded from executable bid/ask comparisons.
- cTrader requires an approved Spotware Open API application and authorized account access.

Before interpreting results, verify that the app is receiving quotes from at least two independent brokers for the same normalized instrument, with executable bid/ask fields, fresh receive timestamps, and acceptable timestamp skew.

## Scanner endpoint

The notebook calls the authenticated read-only endpoint:

`GET /api/agent/opportunities?maxAgeMs=5000&maxSkewMs=250`

The endpoint returns gross cross-broker bid/ask differences. It reports a modelled net edge only when **both** `commissionPerSide` and `slippagePerSide` are supplied. The current model does not fully account for contract multipliers, position sizing, market depth, financing, swaps, currency conversion, partial fills, rejected orders, or the time required to execute both legs. A positive modelled result is a research observation, not a guaranteed or executable profit.

## Security

- Do not paste broker passwords or API tokens into notebook cells or output.
- Store optional credentials in Colab Secrets; never print them.
- The generated agent token is stored in the runtime's local `.env.local` file with restrictive permissions and is not printed.
- Do not share the app proxy URL or expose the app publicly. Use only in your authenticated Colab session. Stop the runtime when finished.

## Runtime limits and validation

Use Colab for development, connector experiments, replay/backtesting, and short research sessions. It cannot provide guaranteed network latency or continuous 24/7 monitoring. Save research output before the runtime stops.

The notebook has been structurally checked as a valid Jupyter notebook, but it still needs to be executed in a real Colab session. GitHub Actions is responsible for the repository's typecheck, unit tests, and production build; a green CI run does not verify broker connectivity or live market data.

# Run Kelnix Market Intelligence in Google Colab

This is a temporary research workstation, not a VPS and not a low-latency execution host. Colab runtimes can disconnect/reset. The scanner is read-only and does not place trades.

## Start

1. Open `colab/Kelnix_Latency_Arbitrage.ipynb` in Google Colab (File → Open notebook → GitHub; paste this repository URL and choose the notebook).
2. Run the cells from top to bottom.
3. The notebook clones the feature branch containing the read-only opportunity scanner, installs Node dependencies, creates private local configuration, and starts the Kelnix web app.
4. Open the app link printed by the notebook. Use the dashboard/bridge pages to inspect incoming quotes.
5. Run the scanner cell to call the authenticated `/api/agent/opportunities` endpoint and inspect cross-broker bid/ask differences.

## Market data is required

An empty opportunity list is not proof that no arbitrage exists; it may mean no supported feeds are connected or no fresh, time-aligned quotes are stored.

- OANDA: use a practice account first. Add `OANDA_ACCOUNT_ID` and `OANDA_API_TOKEN` as Colab Secrets if you have authorized read-only pricing access.
- MT4/MT5: run the broker terminal and Kelnix Expert Advisor on a separate Windows machine. Configure its bridge URL to a secure, reachable Kelnix host. A Colab runtime is not a replacement for MT4/MT5.
- Deriv public ticks are indicative; the opportunity engine excludes indicative quotes from executable bid/ask comparisons.
- cTrader requires an approved Open API application and account authorization.

Do not expose the Colab app publicly without authentication and HTTPS. Do not paste broker passwords, API tokens, or generated secrets into notebook output. The notebook creates a fresh AI_AGENT_TOKEN locally and keeps it out of displayed output.

## Scanner endpoint

The notebook calls:

`GET /api/agent/opportunities?maxAgeMs=5000&maxSkewMs=250`

The endpoint is read-only. Supply both `commissionPerSide` and `slippagePerSide` in the instrument's price units before interpreting a modelled net edge. Position sizing, contract multipliers, financing, swaps, liquidity/depth, rejection risk, conversion and actual fills are not modelled. A positive result is a research observation, not a guaranteed profit or a trade signal.

## Runtime limits

Colab is appropriate for development, connector experiments, replay/backtesting and research. It is not suitable for continuous monitoring, reliable 24/7 collection, co-location or genuine HFT/latency-sensitive order execution. Save/export research data before the runtime stops.

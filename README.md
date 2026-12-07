# Forex Arbitrage Scanner

A read-only forex price comparison dashboard for Deriv and OANDA practice pricing.

## Current scope
- Deriv public WebSocket tick feed
- OANDA v20 practice pricing REST feed
- Bid/ask comparison in both directions
- Estimated cost adjustment and opportunity log
- No order placement or real-money execution

## Setup
1. Copy `.env.example` to `.env.local`.
2. Add your OANDA practice account ID and API token to the server-side variables.
3. Run `npm install` and `npm run dev`.

Deriv public market data does not require an account token. The dashboard labels any Deriv tick without both bid and ask as indicative-only and will not count it as an executable arbitrage signal.

Never commit API tokens. Use Vercel Environment Variables for deployments.

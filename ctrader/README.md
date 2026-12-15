# cTrader Open API quote adapter

This sidecar subscribes to cTrader spot prices and forwards normalized bid/ask observations to Kelnix. It is read-only: it requests account authorization, symbol metadata and spot subscriptions only. It contains no order-placement operations.

## Configure one account per process

Use a distinct `CTRADER_BROKER_LABEL` for every broker/account connection. If you connect two cTrader brokers, run two independent sidecar processes with their own account IDs and access tokens. Do not reuse a label for two independent feeds because the latest-quote store is keyed by broker label and instrument.

Required environment:

- `CTRADER_CLIENT_ID`, `CTRADER_CLIENT_SECRET`, `CTRADER_REDIRECT_URI`: approved Spotware application.
- `CTRADER_ACCESS_TOKEN`: account-authorized OAuth access token. If omitted, the script guides an interactive authorization-code flow.
- `CTRADER_ACCOUNT_ID`: selected account ID; set explicitly when multiple accounts are authorized.
- `CTRADER_ENV`: `demo` or `live`; start with `demo`.
- `CTRADER_BROKER_LABEL`: unique human-readable broker/account label.
- `CONNECTOR_INGEST_TOKEN`: same secret configured on the Kelnix server.
- `CONNECTOR_INGEST_URL`: optional Kelnix batch-ingestion URL.
- `HEARTBEAT_URL`: optional Kelnix heartbeat URL.
- `CTRADER_SYMBOLS`: comma-separated symbols, default `EURUSD,GBPUSD,USDJPY,XAUUSD`.

Install and start:

```bash
python -m pip install -r requirements.txt
python kelnix_ctrader_quotes.py
```

Run the process on the machine/network where the cTrader Open API connection is permitted. For multiple accounts, use separate terminal sessions and separate environment configurations. Keep tokens in environment variables or a protected secret store; never commit them or paste them into chat.

## Partial bid/ask updates

cTrader spot events may update bid and ask independently. The adapter retains the last known side and only forwards a complete, non-crossed bid/ask pair. This prevents valid one-sided updates from being silently discarded while avoiding incomplete quotes being published as full bid/ask observations.

Run the helper tests without installing the cTrader SDK:

```bash
python -m unittest test_quote_state.py
```

Kelnix records the server receive timestamp when the batch reaches its API. Broker timestamps are preserved separately. A quote marked `bid_ask` means the adapter received both sides from cTrader; it does not guarantee available size, order acceptance, or a fill at that price.

The sidecar never places, modifies, or closes orders.

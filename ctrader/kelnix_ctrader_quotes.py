#!/usr/bin/env python3
"""
Read-only cTrader Open API quote adapter for Kelnix.

Uses Spotware's maintained ctrader-open-api Python SDK. It only requests
account authorization, symbol metadata and spot subscriptions. It contains
no order-placement code.
"""
from __future__ import annotations

import json
from collections import deque
import logging
import os
import time
from typing import Any
from urllib.request import Request, urlopen
from urllib.error import URLError, HTTPError

from ctrader_open_api import Auth, Client, EndPoints, Protobuf, TcpProtocol
from ctrader_open_api.messages.OpenApiCommonMessages_pb2 import ProtoHeartbeatEvent
from ctrader_open_api.messages.OpenApiMessages_pb2 import (
    ProtoOAAccountAuthReq,
    ProtoOAAccountAuthRes,
    ProtoOAApplicationAuthReq,
    ProtoOAApplicationAuthRes,
    ProtoOAErrorRes,
    ProtoOAGetAccountListByAccessTokenReq,
    ProtoOAGetAccountListByAccessTokenRes,
    ProtoOASymbolByIdReq,
    ProtoOASymbolByIdRes,
    ProtoOASpotEvent,
    ProtoOASubscribeSpotsReq,
    ProtoOASymbolsListReq,
    ProtoOASymbolsListRes,
)
from twisted.internet import reactor, task

from quote_state import merge_spot_quote
from twisted.internet.threads import deferToThread

logging.basicConfig(
    level=os.getenv("CTRADER_LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s %(message)s",
)
log = logging.getLogger("kelnix-ctrader")

ADAPTER_ID = "ctrader-open-api"
BROKER_LABEL = os.getenv("CTRADER_BROKER_LABEL", "cTrader")
ENVIRONMENT = os.getenv("CTRADER_ENV", "demo").lower()
CLIENT_ID = os.getenv("CTRADER_CLIENT_ID", "").strip()
CLIENT_SECRET = os.getenv("CTRADER_CLIENT_SECRET", "").strip()
REDIRECT_URI = os.getenv("CTRADER_REDIRECT_URI", "").strip()
ACCESS_TOKEN = os.getenv("CTRADER_ACCESS_TOKEN", "").strip()
ACCOUNT_ID = os.getenv("CTRADER_ACCOUNT_ID", "").strip()
SYMBOL_NAMES = {
    item.strip().upper()
    for item in os.getenv("CTRADER_SYMBOLS", "EURUSD,GBPUSD,USDJPY,XAUUSD").split(",")
    if item.strip()
}
INGEST_URL = os.getenv(
    "CONNECTOR_INGEST_URL",
    "http://127.0.0.1:3000/api/connectors/quotes/batch",
).strip()
HEARTBEAT_URL = os.getenv(
    "CONNECTOR_HEARTBEAT_URL",
    "http://127.0.0.1:3000/api/connectors/heartbeat",
).strip()
QUEUE_LIMIT = 10000
BATCH_SIZE = 100
INGEST_TOKEN = os.getenv("CONNECTOR_INGEST_TOKEN", "").strip()

if ENVIRONMENT not in {"demo", "live"}:
    raise SystemExit("CTRADER_ENV must be 'demo' or 'live'.")
if not all([CLIENT_ID, CLIENT_SECRET, REDIRECT_URI, INGEST_TOKEN, BROKER_LABEL]):
    raise SystemExit(
        "Set CTRADER_CLIENT_ID, CTRADER_CLIENT_SECRET, CTRADER_REDIRECT_URI, "
        "CONNECTOR_INGEST_TOKEN and CTRADER_BROKER_LABEL."
    )
if not SYMBOL_NAMES:
    raise SystemExit("Set CTRADER_SYMBOLS to one or more cTrader symbol names.")

state: dict[str, Any] = {
    "account_id": int(ACCOUNT_ID) if ACCOUNT_ID else None,
    "pending_symbols": {},
    "symbols": {},
    "spot_quotes": {},
    "heartbeat": None,
    "flush_loop": None,
    "flush_inflight": False,
    "queue_dropped": 0,
    "retry_not_before": 0.0,
    "authorized": False,
}
quote_queue: deque[dict[str, Any]] = deque()


def obtain_access_token() -> str:
    """Use a saved token, or complete Spotware's authorization-code flow."""
    if ACCESS_TOKEN:
        return ACCESS_TOKEN
    auth = Auth(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI)
    print("\nOpen this cTrader authorization URL in your browser:\n")
    print(auth.getAuthUri(scope="accounts"))
    print("\nAfter authorizing, paste the code from the redirect URL.")
    code = input("Authorization code: ").strip()
    token_data = auth.getToken(code)
    token = token_data.get("accessToken")
    if not token:
        raise RuntimeError(
            "cTrader token exchange failed: "
            + str(token_data.get("errorCode") or token_data.get("description") or "unknown error")
        )
    log.info("Obtained cTrader access token. Store it securely as CTRADER_ACCESS_TOKEN.")
    return str(token)


TOKEN = obtain_access_token()
HOST = (
    EndPoints.PROTOBUF_LIVE_HOST
    if ENVIRONMENT == "live"
    else EndPoints.PROTOBUF_DEMO_HOST
)
client = Client(HOST, EndPoints.PROTOBUF_PORT, TcpProtocol)


def post_batch(quotes: list[dict[str, Any]]) -> bool:
    body = json.dumps({
        "adapterId": ADAPTER_ID,
        "broker": BROKER_LABEL,
        "quotes": quotes,
    }).encode("utf-8")
    request = Request(
        INGEST_URL,
        data=body,
        headers={
            "Authorization": "Bearer " + INGEST_TOKEN,
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urlopen(request, timeout=8) as response:
            if 200 <= response.status < 300:
                return True
            log.warning("Kelnix batch ingestion returned HTTP %s.", response.status)
    except (HTTPError, URLError, TimeoutError, OSError) as exc:
        log.warning("Could not forward cTrader quote batch to Kelnix: %s", exc)
    return False


def restore_batch(batch: list[dict[str, Any]]) -> None:
    for quote in reversed(batch):
        if len(quote_queue) >= QUEUE_LIMIT:
            quote_queue.pop()
            state["queue_dropped"] += 1
        quote_queue.appendleft(quote)


def flush_quote_batch() -> None:
    if state["flush_inflight"] or not quote_queue or time.monotonic() < state["retry_not_before"]:
        return
    batch = [quote_queue.popleft() for _ in range(min(BATCH_SIZE, len(quote_queue)))]
    state["flush_inflight"] = True
    deferred = deferToThread(post_batch, batch)

    def completed(success: bool) -> bool:
        state["flush_inflight"] = False
        if not success:
            state["retry_not_before"] = time.monotonic() + 2.0
            restore_batch(batch)
        else:
            state["retry_not_before"] = 0.0
        return success

    def failed(failure: Any) -> None:
        state["flush_inflight"] = False
        state["retry_not_before"] = time.monotonic() + 2.0
        restore_batch(batch)
        log.error("cTrader batch forwarding failed: %s", failure)

    deferred.addCallbacks(completed, failed)


def enqueue_quote(symbol: str, bid: float, ask: float, broker_time_ms: int | None) -> None:
    if len(quote_queue) >= QUEUE_LIMIT:
        quote_queue.popleft()
        state["queue_dropped"] += 1
        if state["queue_dropped"] == 1 or state["queue_dropped"] % 100 == 0:
            log.warning("cTrader adapter queue overflow; dropped %d oldest observations.", state["queue_dropped"])
    quote_queue.append({
        "symbol": symbol,
        "bid": bid,
        "ask": ask,
        "brokerTimeMs": broker_time_ms,
    })


def authorize_account(account_id: int) -> None:
    state["account_id"] = account_id
    request = ProtoOAAccountAuthReq()
    request.ctidTraderAccountId = account_id
    request.accessToken = TOKEN
    client.send(request).addErrback(on_error)


def subscribe_to_configured_symbols() -> None:
    request = ProtoOASymbolsListReq()
    request.ctidTraderAccountId = state["account_id"]
    request.includeArchivedSymbols = False
    client.send(request)


def on_connected(connected_client: Client) -> None:
    log.info("Connected to cTrader %s endpoint.", ENVIRONMENT)
    request = ProtoOAApplicationAuthReq()
    request.clientId = CLIENT_ID
    request.clientSecret = CLIENT_SECRET
    connected_client.send(request).addErrback(on_error)


def on_disconnected(_client: Client, reason: Any) -> None:
    state["authorized"] = False
    log.error("cTrader disconnected: %s. Restart the adapter after checking connectivity.", reason)


def on_error(failure: Any) -> None:
    log.error("cTrader SDK error: %s", failure)


def post_connector_heartbeat() -> None:
    body = json.dumps({"adapterId": ADAPTER_ID, "broker": BROKER_LABEL}).encode("utf-8")
    request = Request(
        HEARTBEAT_URL,
        data=body,
        headers={
            "Authorization": "Bearer " + INGEST_TOKEN,
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urlopen(request, timeout=8) as response:
            if response.status < 200 or response.status >= 300:
                log.warning("Kelnix heartbeat endpoint returned HTTP %s.", response.status)
    except (HTTPError, URLError, TimeoutError, OSError) as exc:
        log.warning("Could not send cTrader connector heartbeat: %s", exc)


def send_heartbeat() -> None:
    if state["authorized"]:
        client.send(ProtoHeartbeatEvent()).addErrback(on_error)
        deferToThread(post_connector_heartbeat)


def on_message_received(_client: Client, message: Any) -> None:
    try:
        if message.payloadType == ProtoOAApplicationAuthRes().payloadType:
            request = ProtoOAGetAccountListByAccessTokenReq()
            request.accessToken = TOKEN
            client.send(request).addErrback(on_error)
            return

        if message.payloadType == ProtoOAGetAccountListByAccessTokenRes().payloadType:
            response = Protobuf.extract(message)
            accounts = list(getattr(response, "ctidTraderAccount", []))
            eligible = [
                account for account in accounts
                if bool(getattr(account, "isLive", False)) == (ENVIRONMENT == "live")
            ]
            if not eligible:
                log.error("No %s cTrader accounts are authorized for this token.", ENVIRONMENT)
                reactor.stop()
                return
            print("\nAuthorized %s cTrader accounts:" % ENVIRONMENT)
            for account in eligible:
                account_id = int(getattr(account, "ctidTraderAccountId", 0))
                print(f"  {account_id}")
            if ACCOUNT_ID:
                selected_id = int(ACCOUNT_ID)
                if selected_id not in {
                    int(getattr(account, "ctidTraderAccountId", 0)) for account in eligible
                }:
                    log.error("CTRADER_ACCOUNT_ID is not an authorized %s account.", ENVIRONMENT)
                    reactor.stop()
                    return
            elif len(eligible) == 1:
                selected_id = int(getattr(eligible[0], "ctidTraderAccountId"))
            else:
                selected_id = int(input("Enter the cTrader account ID to connect: ").strip())
                if selected_id not in {
                    int(getattr(account, "ctidTraderAccountId", 0)) for account in eligible
                }:
                    log.error("Selected account ID is not an authorized %s account.", ENVIRONMENT)
                    reactor.stop()
                    return
            authorize_account(selected_id)
            return

        if message.payloadType == ProtoOAAccountAuthRes().payloadType:
            state["authorized"] = True
            log.info("cTrader account %s authorized for read-only quote collection.", state["account_id"])
            subscribe_to_configured_symbols()
            if state["heartbeat"] is None:
                state["heartbeat"] = task.LoopingCall(send_heartbeat)
                state["heartbeat"].start(8, now=False)
            if state["flush_loop"] is None:
                state["flush_loop"] = task.LoopingCall(flush_quote_batch)
                state["flush_loop"].start(0.25, now=False)
            return

        if message.payloadType == ProtoOAErrorRes().payloadType:
            error = Protobuf.extract(message)
            log.error("cTrader API error: %s", getattr(error, "description", "unknown"))
            return

        if message.payloadType == ProtoOASymbolsListRes().payloadType:
            response = Protobuf.extract(message)
            pending: dict[int, str] = {}
            for symbol in getattr(response, "symbol", []):
                name = str(getattr(symbol, "symbolName", "")).upper()
                symbol_id = int(getattr(symbol, "symbolId", 0))
                normalized_name = "".join(ch for ch in name if ch.isalnum())
                if normalized_name in SYMBOL_NAMES and symbol_id > 0:
                    pending[symbol_id] = name
            state["pending_symbols"] = pending
            found_names = {
                "".join(ch for ch in name if ch.isalnum())
                for name in pending.values()
            }
            missing = sorted(SYMBOL_NAMES - found_names)
            if missing:
                log.warning("Configured symbols not found on this cTrader account: %s", ", ".join(missing))
            if not pending:
                log.error("No configured cTrader symbols were found; check CTRADER_SYMBOLS.")
                return
            details_request = ProtoOASymbolByIdReq()
            details_request.ctidTraderAccountId = state["account_id"]
            details_request.symbolId.extend(pending.keys())
            client.send(details_request).addErrback(on_error)
            return

        if message.payloadType == ProtoOASymbolByIdRes().payloadType:
            response = Protobuf.extract(message)
            found: dict[int, dict[str, Any]] = {}
            for symbol in getattr(response, "symbol", []):
                symbol_id = int(getattr(symbol, "symbolId", 0))
                name = state["pending_symbols"].get(symbol_id)
                digits = int(getattr(symbol, "digits", 5))
                if name and symbol_id > 0:
                    found[symbol_id] = {"name": name, "digits": digits}
            state["symbols"] = found
            if not found:
                log.error("cTrader returned no full symbol specifications; refusing to publish quotes.")
                return
            request = ProtoOASubscribeSpotsReq()
            request.ctidTraderAccountId = state["account_id"]
            request.symbolId.extend(found.keys())
            request.subscribeToSpotTimestamp = True
            client.send(request).addErrback(on_error)
            log.info("Subscribed to %d cTrader symbols: %s", len(found), ", ".join(v["name"] for v in found.values()))
            return

        if message.payloadType == ProtoOASpotEvent().payloadType:
            event = Protobuf.extract(message)
            symbol_info = state["symbols"].get(int(getattr(event, "symbolId", 0)))
            if not symbol_info:
                return
            raw_bid = int(getattr(event, "bid", 0))
            raw_ask = int(getattr(event, "ask", 0))
            digits = symbol_info["digits"]
            previous = state["spot_quotes"].get(int(getattr(event, "symbolId", 0)), {})
            bid, ask, complete_quote = merge_spot_quote(
                previous.get("bid"), previous.get("ask"), raw_bid, raw_ask, digits
            )
            state["spot_quotes"][int(getattr(event, "symbolId", 0))] = {
                "bid": bid, "ask": ask,
            }
            if complete_quote is None:
                if bid is not None and ask is not None and ask < bid:
                    log.warning("Ignored crossed cTrader quote for %s.", symbol_info["name"])
                return
            bid, ask = complete_quote
            timestamp = int(getattr(event, "timestamp", 0) or 0) or None
            # Spotware documents a Unix timestamp; accept either seconds or
            # milliseconds because the field documentation does not specify units.
            broker_time_ms = (
                timestamp if timestamp and timestamp > 10**12
                else timestamp * 1000 if timestamp else None
            )
            enqueue_quote(symbol_info["name"], bid, ask, broker_time_ms)
            return
    except Exception:
        log.exception("Failed to process cTrader message.")


client.setConnectedCallback(on_connected)
client.setDisconnectedCallback(on_disconnected)
client.setMessageReceivedCallback(on_message_received)

log.info("Starting read-only cTrader quote adapter (%s).", ENVIRONMENT)
client.startService()
reactor.run()

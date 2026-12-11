import { NextRequest, NextResponse } from "next/server";
import { upsertBridgeQuote } from "@/lib/bridge-store";
import { appendMarketTick } from "@/lib/tick-history";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

function normalizeInstrument(value: string): string {
  const clean = value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!clean || clean.length > 30) return "";
  // Standard six-character FX symbols become the same canonical form used
  // by the existing analysis engine. Other instruments retain a safe label.
  if (/^[A-Z]{6}$/.test(clean)) return clean.slice(0, 3) + "/" + clean.slice(3);
  return clean;
}

export async function POST(request: NextRequest) {
  const expected = process.env.CONNECTOR_INGEST_TOKEN;
  if (!expected) return NextResponse.json({ error: "Generic connector ingestion is not configured." }, { status: 503 });
  const authorization = request.headers.get("authorization") ?? "";
  const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!safeEqual(supplied, expected)) return NextResponse.json({ error: "Unauthorized connector request." }, { status: 401 });

  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 }); }

  const adapterId = String(body.adapterId ?? "").trim().slice(0, 60);
  const broker = String(body.broker ?? "").trim().slice(0, 60);
  const symbol = String(body.symbol ?? "").trim().slice(0, 30);
  const instrument = normalizeInstrument(symbol);
  const bid = Number(body.bid);
  const ask = Number(body.ask);
  const rawBrokerTime = body.brokerTimeMs == null ? null : Number(body.brokerTimeMs);

  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(adapterId) ||
      !/^[a-zA-Z0-9][a-zA-Z0-9 _.-]*$/.test(broker) ||
      !instrument || !Number.isFinite(bid) || !Number.isFinite(ask) ||
      bid <= 0 || ask < bid ||
      (rawBrokerTime !== null && (!Number.isFinite(rawBrokerTime) || rawBrokerTime <= 0))) {
    return NextResponse.json({ error: "Invalid adapterId, broker, instrument, bid, ask or brokerTimeMs." }, { status: 400 });
  }

  const quote = {
    broker,
    symbol,
    pair: instrument,
    bid,
    ask,
    brokerTimeMs: rawBrokerTime,
    receivedAtMs: Date.now(),
    quoteType: "bid_ask" as const,
  };

  upsertBridgeQuote(quote);
  try {
    await appendMarketTick(quote);
  } catch {
    return NextResponse.json({
      accepted: false,
      error: "Quote validated but history could not be persisted. Check TICK_DATA_DIR and disk permissions.",
    }, { status: 507 });
  }

  return NextResponse.json({
    accepted: true,
    adapterId,
    broker,
    instrument,
    receivedAtMs: quote.receivedAtMs,
    mode: "read-only",
  }, { headers: { "Cache-Control": "no-store" } });
}

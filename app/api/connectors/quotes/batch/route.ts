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
  return /^[A-Z]{6}$/.test(clean) ? clean.slice(0, 3) + "/" + clean.slice(3) : clean;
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
  const quotes = body.quotes;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(adapterId) ||
      !/^[a-zA-Z0-9][a-zA-Z0-9 _.-]*$/.test(broker) ||
      !Array.isArray(quotes) || quotes.length < 1 || quotes.length > 500) {
    return NextResponse.json({ error: "Provide a valid adapterId, broker and between 1 and 500 quotes." }, { status: 400 });
  }

  const receivedAtMs = Date.now();
  const accepted: Array<{ instrument: string; symbol: string; bid: number; ask: number; brokerTimeMs: number | null }> = [];
  const rejected: Array<{ index: number; reason: string }> = [];

  quotes.forEach((item: unknown, index: number) => {
    if (!item || typeof item !== "object") {
      rejected.push({ index, reason: "Quote must be an object." });
      return;
    }
    const row = item as Record<string, unknown>;
    const symbol = String(row.symbol ?? "").trim().slice(0, 30);
    const instrument = normalizeInstrument(symbol);
    const bid = Number(row.bid);
    const ask = Number(row.ask);
    const brokerTimeMs = row.brokerTimeMs == null ? null : Number(row.brokerTimeMs);
    if (!instrument || !Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask < bid ||
        (brokerTimeMs !== null && (!Number.isFinite(brokerTimeMs) || brokerTimeMs <= 0))) {
      rejected.push({ index, reason: "Invalid symbol, bid, ask or brokerTimeMs." });
      return;
    }
    accepted.push({ instrument, symbol, bid, ask, brokerTimeMs });
  });

  if (accepted.length === 0) {
    return NextResponse.json({ accepted: 0, rejected, adapterId, broker }, { status: 400 });
  }

  try {
    for (const item of accepted) {
      const quote = {
        broker,
        symbol: item.symbol,
        pair: item.instrument,
        bid: item.bid,
        ask: item.ask,
        brokerTimeMs: item.brokerTimeMs,
        receivedAtMs,
        quoteType: "bid_ask" as const,
      };
      upsertBridgeQuote(quote);
      await appendMarketTick(quote);
    }
  } catch {
    return NextResponse.json({
      accepted: 0,
      rejected,
      error: "Batch could not be fully persisted. Check TICK_DATA_DIR and disk permissions; retrying may resend already-written observations.",
    }, { status: 507 });
  }

  return NextResponse.json({
    adapterId,
    broker,
    accepted: accepted.length,
    rejected,
    receivedAtMs,
    mode: "read-only",
  }, { headers: { "Cache-Control": "no-store" } });
}

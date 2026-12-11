import { NextRequest, NextResponse } from "next/server";
import { upsertBridgeQuote } from "@/lib/bridge-store";
import { appendMarketTicks } from "@/lib/tick-history";
import { resolveInstrumentSymbol } from "@/lib/connectors/symbol-mapping";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

export async function POST(request: NextRequest) {
  const expected = process.env.MT4_BRIDGE_TOKEN;
  if (!expected) return NextResponse.json({ error: "MT4/MT5 bridge is not configured on this server." }, { status: 503 });
  const authorization = request.headers.get("authorization") ?? "";
  const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!safeEqual(supplied, expected)) return NextResponse.json({ error: "Unauthorized bridge request." }, { status: 401 });

  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 }); }

  const broker = String(body.broker ?? "").trim().slice(0, 40);
  const adapterId = String(body.adapterId ?? "mt-bridge").trim().slice(0, 60);
  const rows = body.quotes;
  if (!broker || !/^[a-zA-Z0-9 _.-]+$/.test(broker) ||
      !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(adapterId) || !Array.isArray(rows) || rows.length < 1 || rows.length > 500) {
    return NextResponse.json({ error: "Provide a valid broker and between 1 and 500 quote observations." }, { status: 400 });
  }

  const receivedAtMs = Date.now();
  const rejected: Array<{ index: number; reason: string }> = [];
  const valid: Array<{ symbol: string; pair: string; bid: number; ask: number; brokerTimeMs: number | null }> = [];

  rows.forEach((entry: unknown, index: number) => {
    if (!entry || typeof entry !== "object") {
      rejected.push({ index, reason: "Quote must be an object." });
      return;
    }
    const row = entry as Record<string, unknown>;
    const symbol = String(row.symbol ?? "").trim().slice(0, 30);
    const pair = resolveInstrumentSymbol({ symbol, broker, adapterId });
    const bid = Number(row.bid), ask = Number(row.ask);
    const rawTime = row.brokerTimeMs == null ? null : Number(row.brokerTimeMs);
    if (!pair || !Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask < bid ||
        (rawTime !== null && (!Number.isFinite(rawTime) || rawTime <= 0))) {
      rejected.push({ index, reason: "Invalid or unsupported symbol, bid, ask or brokerTimeMs." });
      return;
    }
    valid.push({ symbol, pair, bid, ask, brokerTimeMs: rawTime });
  });

  if (valid.length === 0) {
    return NextResponse.json({ accepted: 0, rejected }, { status: 400 });
  }

  let persisted = 0;
  try {
    const persistedQuotes = valid.map((row) => ({
      broker, adapterId, symbol: row.symbol, pair: row.pair, bid: row.bid, ask: row.ask,
      brokerTimeMs: row.brokerTimeMs, receivedAtMs, quoteType: "bid_ask" as const,
    }));
    await appendMarketTicks(persistedQuotes);
    for (const quote of persistedQuotes) upsertBridgeQuote(quote);
    persisted = persistedQuotes.length;
  } catch {
    return NextResponse.json({
      accepted: persisted,
      rejected,
      error: "Batch persistence was interrupted. The terminal should retry; duplicate observations may be stored again if the server committed before the connection failed.",
    }, { status: 507 });
  }

  return NextResponse.json({
    accepted: persisted,
    rejected,
    broker,
    adapterId,
    receivedAtMs,
    mode: "read-only",
  }, { headers: { "Cache-Control": "no-store" } });
}

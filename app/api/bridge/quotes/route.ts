import { NextRequest, NextResponse } from "next/server";
import { upsertBridgeQuote } from "@/lib/bridge-store";
import { readLatestMarketQuotes } from "@/lib/tick-history";
import { appendMarketTick } from "@/lib/tick-history";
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
  if (!expected) return NextResponse.json({ error: "MT4 bridge is not configured on this server." }, { status: 503 });
  const authorization = request.headers.get("authorization") ?? "";
  const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!safeEqual(supplied, expected)) return NextResponse.json({ error: "Unauthorized bridge request." }, { status: 401 });

  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 }); }

  const broker = String(body.broker ?? "").trim().slice(0, 40);
  const symbol = String(body.symbol ?? "").trim().slice(0, 30);
  const pair = resolveInstrumentSymbol({ symbol, broker, adapterId: "mt-bridge" });
  const bid = Number(body.bid), ask = Number(body.ask), brokerTimeMs = Number(body.brokerTimeMs);
  if (!broker || !/^[a-zA-Z0-9 _.-]+$/.test(broker) || !pair ||
      !Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask < bid) {
    return NextResponse.json({ error: "Invalid broker, supported symbol, bid or ask." }, { status: 400 });
  }

  const receivedAtMs = Date.now();
  const quote = {
    broker, adapterId: "mt-bridge", symbol, pair, bid, ask,
    brokerTimeMs: Number.isFinite(brokerTimeMs) && brokerTimeMs > 0 ? brokerTimeMs : null,
    receivedAtMs, quoteType: "bid_ask" as const,
  };
  try {
    await appendMarketTick(quote);
    upsertBridgeQuote(quote);
  }
  catch { return NextResponse.json({ error: "Quote could not be persisted. Check database connectivity or local storage permissions." }, { status: 507 }); }
  return NextResponse.json({ accepted: true, pair, broker, receivedAtMs }, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET() {
  const now = Date.now();
  let stored;
  try { stored = await readLatestMarketQuotes(); }
  catch { return NextResponse.json({ error: "Market storage unavailable." }, { status: 503 }); }
  const latest = stored.map((quote) => ({
    ...quote, ageMs: Math.max(0, now - quote.receivedAtMs),
    fresh: now - quote.receivedAtMs <= 5000,
  }));
  return NextResponse.json({
    provider: "Normalized market quote store",
    quotes: latest,
    receivedCount: latest.length,
    generatedAtMs: now,
    note: "Quotes are provider observations, not guaranteed executable fills.",
  }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}

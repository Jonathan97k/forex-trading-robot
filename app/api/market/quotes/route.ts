import { NextRequest, NextResponse } from "next/server";
import { upsertBridgeQuote } from "@/lib/bridge-store";
import { appendMarketTick } from "@/lib/tick-history";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const symbols: Record<string, string> = {
  frxEURUSD: "EUR/USD", frxGBPUSD: "GBP/USD",
  frxUSDJPY: "USD/JPY", frxAUDUSD: "AUD/USD",
};

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return NextResponse.json({ error: "Same-origin browser request required." }, { status: 403 });
  try {
    if (new URL(origin).host !== host) return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  } catch {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }

  const symbol = String(body.symbol ?? "");
  const pair = symbols[symbol];
  const quote = Number(body.quote);
  const providerTimeMs = Number(body.providerTimeMs);
  if (!pair || !Number.isFinite(quote) || quote <= 0) {
    return NextResponse.json({ error: "Unsupported symbol or invalid quote." }, { status: 400 });
  }

  const receivedAtMs = Date.now();
  const observation = {
    broker: "Deriv", adapterId: "deriv-public", symbol, pair, bid: quote, ask: quote,
    brokerTimeMs: Number.isFinite(providerTimeMs) && providerTimeMs > 0 ? providerTimeMs : null,
    receivedAtMs, quoteType: "indicative" as const,
  };
  try {
    await appendMarketTick(observation);
    upsertBridgeQuote(observation);
  }
  catch {
    return NextResponse.json({ error: "Quote received but history could not be written." }, { status: 507 });
  }
  return NextResponse.json({ accepted: true, pair, receivedAtMs }, {
    headers: { "Cache-Control": "no-store" },
  });
}

import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type BridgeQuote = {
  broker: string;
  symbol: string;
  pair: string;
  bid: number;
  ask: number;
  brokerTimeMs: number | null;
  receivedAtMs: number;
};

type BridgeStore = Map<string, BridgeQuote>;
const globalStore = globalThis as typeof globalThis & { __forexBridgeQuotes?: BridgeStore };
const quotes = globalStore.__forexBridgeQuotes ?? new Map<string, BridgeQuote>();
globalStore.__forexBridgeQuotes = quotes;

const SYMBOLS: Record<string, string> = {
  EURUSD: "EUR/USD", GBPUSD: "GBP/USD", USDJPY: "USD/JPY",
  AUDUSD: "AUD/USD", USDCAD: "USD/CAD", USDCHF: "USD/CHF",
  NZDUSD: "NZD/USD", EURGBP: "EUR/GBP", EURJPY: "EUR/JPY",
  GBPJPY: "GBP/JPY", XAUUSD: "XAU/USD", XAGUSD: "XAG/USD",
};

function normalizeSymbol(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

export async function POST(request: NextRequest) {
  const expected = process.env.MT4_BRIDGE_TOKEN;
  if (!expected) {
    return NextResponse.json({ error: "MT4 bridge is not configured on this server." }, { status: 503 });
  }
  const authorization = request.headers.get("authorization") ?? "";
  const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!safeEqual(supplied, expected)) {
    return NextResponse.json({ error: "Unauthorized bridge request." }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const broker = String(body.broker ?? "").trim().slice(0, 40);
  const symbol = String(body.symbol ?? "").trim().slice(0, 30);
  const normalized = normalizeSymbol(symbol);
  const exactPair = SYMBOLS[normalized];
  const suffixPair = exactPair ?? Object.keys(SYMBOLS)
    .sort((a, b) => b.length - a.length)
    .find((known) => normalized.startsWith(known) || normalized.endsWith(known));
  const pair = exactPair ?? (suffixPair ? SYMBOLS[suffixPair] : undefined);
  const bid = Number(body.bid);
  const ask = Number(body.ask);
  const brokerTimeMs = Number(body.brokerTimeMs);

  if (!broker || !/^[a-zA-Z0-9 _.-]+$/.test(broker) || !pair ||
      !Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask <= 0 || ask < bid) {
    return NextResponse.json({ error: "Invalid broker, supported symbol, bid or ask." }, { status: 400 });
  }

  const receivedAtMs = Date.now();
  const quote: BridgeQuote = {
    broker,
    symbol,
    pair,
    bid,
    ask,
    brokerTimeMs: Number.isFinite(brokerTimeMs) && brokerTimeMs > 0 ? brokerTimeMs : null,
    receivedAtMs,
  };
  quotes.set(`${broker.toLowerCase()}:${pair}`, quote);

  return NextResponse.json({ accepted: true, pair, broker, receivedAtMs }, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET() {
  const now = Date.now();
  const latest = [...quotes.values()]
    .sort((a, b) => a.broker.localeCompare(b.broker) || a.pair.localeCompare(b.pair))
    .map((quote) => ({ ...quote, ageMs: now - quote.receivedAtMs, fresh: now - quote.receivedAtMs <= 5000 }));

  return NextResponse.json({
    provider: "MT4/MT5 bridge",
    quotes: latest,
    receivedCount: latest.length,
    generatedAtMs: now,
    note: "Quotes are observations from the connected terminal, not guaranteed executable fills.",
  }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}

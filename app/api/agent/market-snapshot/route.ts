import { NextRequest, NextResponse } from "next/server";
import { readLatestMarketQuotes } from "@/lib/tick-history";
import { authorizeAgent } from "@/lib/agent-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const denied = authorizeAgent(request);
  if (denied) return denied;
  const now = Date.now();
  let storedQuotes;
  try { storedQuotes = await readLatestMarketQuotes(); }
  catch { return NextResponse.json({ error: "Market storage is unavailable." }, { status: 503 }); }
  const quotes = storedQuotes.map((quote) => ({
    ...quote,
    quoteType: quote.quoteType ?? "bid_ask",
    ageMs: Math.max(0, now - quote.receivedAtMs),
    fresh: now - quote.receivedAtMs <= 5000,
  }));
  return NextResponse.json({
    schemaVersion: "1.0",
    generatedAtMs: now,
    brokerCount: new Set(quotes.map((q) => q.broker)).size,
    quoteCount: quotes.length,
    quotes,
    safety: {
      mode: "read-only",
      executionEnabled: false,
      warning: "Deriv public ticks are indicative and excluded from executable comparisons. Observed quotes are not proof of executable arbitrage. Validate feed timestamps, quote age, costs, liquidity and fills independently.",
    },
  }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}

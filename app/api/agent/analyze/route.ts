import { NextRequest, NextResponse } from "next/server";
import { readLatestMarketQuotes } from "@/lib/tick-history";
import { authorizeAgent } from "@/lib/agent-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const denied = authorizeAgent(request);
  if (denied) return denied;
  const now = Date.now();
  const maxAgeMs = Math.min(30000, Math.max(500, Number(request.nextUrl.searchParams.get("maxAgeMs")) || 5000));
  let latestQuotes;
  try { latestQuotes = await readLatestMarketQuotes(); }
  catch { return NextResponse.json({ error: "Market storage is unavailable." }, { status: 503 }); }
  const grouped = new Map<string, typeof latestQuotes>();
  for (const quote of latestQuotes) {
    if (quote.quoteType === "indicative" || now - quote.receivedAtMs > maxAgeMs) continue;
    const list = grouped.get(quote.pair) ?? [];
    list.push(quote);
    grouped.set(quote.pair, list);
  }

  const comparisons = [...grouped.entries()].flatMap(([pair, quotes]) => {
    const results: Array<{
      pair: string;
      brokerA: string;
      brokerB: string;
      buyA_sellB: number;
      buyB_sellA: number;
      bestObservedGrossDifference: number;
      direction: string;
      ageAMs: number;
      ageBMs: number;
      timestampSkewMs: number;
    }> = [];
    for (let i = 0; i < quotes.length; i++) {
      for (let j = i + 1; j < quotes.length; j++) {
        const a = quotes[i], b = quotes[j];
        const buyA_sellB = b.bid - a.ask;
        const buyB_sellA = a.bid - b.ask;
        const edge = Math.max(buyA_sellB, buyB_sellA);
        results.push({
          pair,
          brokerA: a.broker,
          brokerB: b.broker,
          buyA_sellB,
          buyB_sellA,
          bestObservedGrossDifference: edge,
          direction: edge <= 0 ? "none" : edge === buyA_sellB
            ? `buy ${a.broker} / sell ${b.broker}`
            : `buy ${b.broker} / sell ${a.broker}`,
          ageAMs: now - a.receivedAtMs,
          ageBMs: now - b.receivedAtMs,
          timestampSkewMs: Math.abs(a.receivedAtMs - b.receivedAtMs),
        });
      }
    }
    return results;
  });
  comparisons.sort((a, b) => b.bestObservedGrossDifference - a.bestObservedGrossDifference);
  return NextResponse.json({
    schemaVersion: "1.0",
    generatedAtMs: now,
    maxAgeMs,
    comparisonCount: comparisons.length,
    comparisons,
    disclaimer: "Gross observed quote differences only. Not net profit, not an execution signal, and not proof that both prices can be filled.",
  }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}

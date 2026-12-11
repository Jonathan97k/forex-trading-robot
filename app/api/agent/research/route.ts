import { NextRequest, NextResponse } from "next/server";
import { authorizeAgent } from "@/lib/agent-auth";
import { readMarketTicks } from "@/lib/tick-history";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Tick = Awaited<ReturnType<typeof readMarketTicks>>[number];

function pipSize(pair: string): number | null {
  if (pair.endsWith("/JPY")) return 0.01;
  if (/^[A-Z]{3}\/[A-Z]{3}$/.test(pair)) return 0.0001;
  return null;
}

function nearestComparisons(a: Tick[], b: Tick[], maxSkewMs: number) {
  let j = 0;
  const observations: Array<{
    receivedAtMs: number;
    skewMs: number;
    buyA_sellB: number;
    buyB_sellA: number;
  }> = [];
  for (const left of a) {
    while (j + 1 < b.length &&
      Math.abs(b[j + 1].receivedAtMs - left.receivedAtMs) <=
      Math.abs(b[j].receivedAtMs - left.receivedAtMs)) j++;
    if (!b[j]) continue;
    const skewMs = Math.abs(b[j].receivedAtMs - left.receivedAtMs);
    if (skewMs > maxSkewMs) continue;
    observations.push({
      receivedAtMs: Math.max(left.receivedAtMs, b[j].receivedAtMs),
      skewMs,
      buyA_sellB: b[j].bid - left.ask,
      buyB_sellA: left.bid - b[j].ask,
    });
  }
  return observations;
}

export async function GET(request: NextRequest) {
  const denied = authorizeAgent(request);
  if (denied) return denied;
  const params = request.nextUrl.searchParams;
  const hours = Math.min(168, Math.max(1, Number(params.get("hours")) || 24));
  const maxSkewMs = Math.min(5000, Math.max(10, Number(params.get("maxSkewMs")) || 250));
  const sinceMs = Date.now() - hours * 60 * 60 * 1000;

  try {
    const ticks = (await readMarketTicks({ sinceMs, limit: 10000 }))
      .filter((tick) => tick.quoteType !== "indicative" &&
        Number.isFinite(tick.bid) && Number.isFinite(tick.ask) && tick.ask >= tick.bid)
      .sort((a, b) => a.receivedAtMs - b.receivedAtMs);
    const groups = new Map<string, Map<string, Tick[]>>();
    for (const tick of ticks) {
      const brokers = groups.get(tick.pair) ?? new Map<string, Tick[]>();
      const feed = brokers.get(tick.broker) ?? [];
      feed.push(tick);
      brokers.set(tick.broker, feed);
      groups.set(tick.pair, brokers);
    }

    const comparisons = [];
    for (const [pair, brokers] of groups) {
      const feeds = [...brokers.entries()];
      for (let i = 0; i < feeds.length; i++) {
        for (let k = i + 1; k < feeds.length; k++) {
          const [brokerA, quotesA] = feeds[i];
          const [brokerB, quotesB] = feeds[k];
          const samples = nearestComparisons(quotesA, quotesB, maxSkewMs);
          if (!samples.length) continue;
          const best = samples.reduce((current, item) =>
            Math.max(item.buyA_sellB, item.buyB_sellA) >
            Math.max(current.buyA_sellB, current.buyB_sellA) ? item : current);
          const edges = samples.map((item) => Math.max(item.buyA_sellB, item.buyB_sellA));
          const positive = edges.filter((edge) => edge > 0);
          const scale = pipSize(pair);
          comparisons.push({
            pair, brokerA, brokerB,
            alignedSamples: samples.length,
            positiveGrossObservationCount: positive.length,
            positiveGrossObservationRate: positive.length / samples.length,
            meanBestGrossDifference: edges.reduce((sum, edge) => sum + edge, 0) / edges.length,
            maxObservedGrossDifference: Math.max(...edges),
            maxObservedGrossDifferencePips: scale ? Math.max(...edges) / scale : null,
            bestDirection: best.buyA_sellB >= best.buyB_sellA
              ? `buy ${brokerA} / sell ${brokerB}`
              : `buy ${brokerB} / sell ${brokerA}`,
            bestObservationAtMs: best.receivedAtMs,
            bestTimestampSkewMs: best.skewMs,
            averageTimestampSkewMs: samples.reduce((sum, item) => sum + item.skewMs, 0) / samples.length,
          });
        }
      }
    }
    comparisons.sort((a, b) => b.maxObservedGrossDifference - a.maxObservedGrossDifference);
    return NextResponse.json({
      schemaVersion: "1.0",
      generatedAtMs: Date.now(),
      windowHours: hours,
      maxSkewMs,
      recordedTickCount: ticks.length,
      comparisonCount: comparisons.length,
      comparisons,
      interpretation: "Historical nearest-time quote comparison using collector receive timestamps. Gross quote differences are not net returns, proof of simultaneous executable prices, or evidence of fillability. Results depend on capture cadence, clock/transport delays, spread, fees, slippage, liquidity, and broker execution rules.",
      safety: { mode: "read-only", executionEnabled: false },
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Historical research could not be calculated from tick storage." }, { status: 500 });
  }
}

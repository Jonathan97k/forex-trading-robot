import { NextRequest, NextResponse } from "next/server";
import { authorizeAgent } from "@/lib/agent-auth";
import { readLatestMarketQuotes } from "@/lib/tick-history";
import { analyzeLatencyDifferences } from "@/lib/latency-arbitrage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function nonNegativeParam(params: URLSearchParams, name: string): number | undefined {
  if (!params.has(name)) return undefined;
  const value = Number(params.get(name));
  return Number.isFinite(value) && value >= 0 ? value : Number.NaN;
}

export async function GET(request: NextRequest) {
  const denied = authorizeAgent(request);
  if (denied) return denied;
  const params = request.nextUrl.searchParams;
  const maxReferenceAgeMs = Math.min(10000, Math.max(100, Number(params.get("maxReferenceAgeMs")) || 1500));
  const minReceiveGapMs = Math.min(30000, Math.max(1, Number(params.get("minReceiveGapMs")) || 250));
  const maxLaggingAgeMs = Math.min(120000, Math.max(maxReferenceAgeMs, Number(params.get("maxLaggingAgeMs")) || 15000));
  const costs = nonNegativeParam(params, "estimatedRoundTripCosts");
  if (Number.isNaN(costs)) {
    return NextResponse.json({ error: "estimatedRoundTripCosts must be a finite, non-negative price amount." }, { status: 400 });
  }

  const generatedAtMs = Date.now();
  try {
    const quotes = await readLatestMarketQuotes();
    const observations = analyzeLatencyDifferences(quotes, generatedAtMs, {
      maxReferenceAgeMs, minReceiveGapMs, maxLaggingAgeMs,
      estimatedRoundTripCosts: costs,
    });
    return NextResponse.json({
      schemaVersion: "1.0",
      generatedAtMs,
      mode: "read-only",
      executionEnabled: false,
      sourceQuoteCount: quotes.length,
      observationCount: observations.length,
      settings: { maxReferenceAgeMs, minReceiveGapMs, maxLaggingAgeMs,
        estimatedRoundTripCosts: costs ?? null },
      observations,
      interpretation: "This endpoint detects receive-time divergence between a fresh quote and an older quote. potential_net_edge is only a research candidate when both feeds explicitly provide bid/ask data and an estimated cost is supplied. It does not establish synchronized broker clocks, executable liquidity, order acceptance, fill probability, or profit. Indicative feeds are never classified as executable.",
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Could not read latest broker quotes." }, { status: 503 });
  }
}

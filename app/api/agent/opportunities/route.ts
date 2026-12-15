import { NextRequest, NextResponse } from "next/server";
import { authorizeAgent } from "@/lib/agent-auth";
import { readLatestMarketQuotes } from "@/lib/tick-history";
import { compareExecutableQuotes, parseNonNegativeCost } from "@/lib/arbitrage-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const denied = authorizeAgent(request);
  if (denied) return denied;

  const params = request.nextUrl.searchParams;
  const now = Date.now();
  const maxAgeMs = Math.min(30000, Math.max(500, Number(params.get("maxAgeMs")) || 5000));
  const maxSkewMs = Math.min(5000, Math.max(10, Number(params.get("maxSkewMs")) || 250));
  const commission = parseNonNegativeCost(params.get("commissionPerSide"));
  const slippage = parseNonNegativeCost(params.get("slippagePerSide"));
  const costsConfigured = commission !== undefined && slippage !== undefined;

  if ((params.has("commissionPerSide") && commission === undefined) ||
      (params.has("slippagePerSide") && slippage === undefined)) {
    return NextResponse.json({
      error: "Cost inputs must be finite, non-negative price units per trade side.",
    }, { status: 400 });
  }

  let latestQuotes;
  try {
    latestQuotes = await readLatestMarketQuotes();
  } catch {
    return NextResponse.json({ error: "Market storage is unavailable." }, { status: 503 });
  }

  const opportunities = compareExecutableQuotes(
    latestQuotes,
    now,
    maxAgeMs,
    maxSkewMs,
    costsConfigured ? {
      commissionPerSide: commission!,
      slippagePerSide: slippage!,
    } : undefined,
  );

  return NextResponse.json({
    schemaVersion: "1.0",
    generatedAtMs: now,
    mode: "read-only",
    executionEnabled: false,
    maxAgeMs,
    maxSkewMs,
    costsConfigured,
    costUnits: "price units per side, applied to both buy and sell legs",
    opportunityCount: opportunities.length,
    opportunities,
    interpretation: costsConfigured
      ? "Positive netEdge is a modelled observation after the supplied commission and slippage assumptions. It is not proof of executable fills or profit; depth, financing, swaps, conversion, rejection risk and execution latency remain unmodelled."
      : "Gross bid/ask observations only. No net edge is reported until both commissionPerSide and slippagePerSide are supplied. This endpoint does not place trades.",
  }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}

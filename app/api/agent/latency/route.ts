import { NextRequest, NextResponse } from "next/server";
import { authorizeAgent } from "@/lib/agent-auth";
import { readMarketTicks } from "@/lib/tick-history";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function percentile(values: number[], p: number) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
}

export async function GET(request: NextRequest) {
  const denied = authorizeAgent(request);
  if (denied) return denied;
  const hours = Math.min(168, Math.max(1, Number(request.nextUrl.searchParams.get("hours")) || 24));
  const sinceMs = Date.now() - hours * 60 * 60 * 1000;
  try {
    const ticks = await readMarketTicks({ sinceMs, limit: 10000 });
    const groups = new Map<string, typeof ticks>();
    for (const tick of ticks) {
      const key = `${tick.adapterId ?? "legacy-feed"}|${tick.broker}|${tick.pair}`;
      const group = groups.get(key) ?? [];
      group.push(tick);
      groups.set(key, group);
    }
    const feeds = [...groups.entries()].map(([key, group]) => {
      group.sort((a, b) => a.receivedAtMs - b.receivedAtMs);
      const intervals = group.slice(1).map((tick, index) => tick.receivedAtMs - group[index].receivedAtMs);
      const offsets = group.flatMap((tick) =>
        tick.brokerTimeMs === null ? [] : [tick.receivedAtMs - tick.brokerTimeMs]);
      return {
        adapterId: group[0].adapterId ?? "legacy-feed",
        broker: group[0].broker,
        pair: group[0].pair,
        samples: group.length,
        medianInterarrivalMs: percentile(intervals, 0.5),
        p95InterarrivalMs: percentile(intervals, 0.95),
        medianReceiveMinusBrokerClockMs: percentile(offsets, 0.5),
        p95ReceiveMinusBrokerClockMs: percentile(offsets, 0.95),
        latestReceivedAtMs: group[group.length - 1].receivedAtMs,
      };
    });
    return NextResponse.json({
      schemaVersion: "1.0",
      windowHours: hours,
      sampleCount: ticks.length,
      feeds,
      interpretation: "Inter-arrival measurements describe this collector's observed cadence. Receive-minus-broker-clock is an uncalibrated clock offset plus transport delay; it is NOT one-way network latency unless both clocks are synchronized and offset-calibrated.",
      safety: { mode: "read-only", executionEnabled: false },
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Could not calculate feed metrics from tick history." }, { status: 500 });
  }
}

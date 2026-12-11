import { NextRequest, NextResponse } from "next/server";
import { authorizeAgent } from "@/lib/agent-auth";
import { marketStorageMode, readMarketTicks } from "@/lib/tick-history";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const denied = authorizeAgent(request);
  if (denied) return denied;

  const params = request.nextUrl.searchParams;
  const now = Date.now();
  const sinceMs = params.has("sinceMs") ? Number(params.get("sinceMs")) : undefined;
  const untilMs = params.has("untilMs") ? Number(params.get("untilMs")) : undefined;
  const requestedLimit = Number(params.get("limit")) || 1000;
  if ((sinceMs !== undefined && !Number.isFinite(sinceMs)) ||
      (untilMs !== undefined && !Number.isFinite(untilMs)) ||
      (sinceMs !== undefined && untilMs !== undefined && sinceMs > untilMs)) {
    return NextResponse.json({ error: "Invalid time range." }, { status: 400 });
  }

  try {
    const ticks = await readMarketTicks({
      sinceMs, untilMs,
      broker: params.get("broker") || undefined,
      pair: params.get("pair") || undefined,
      adapterId: params.get("adapterId") || undefined,
      limit: requestedLimit,
    });
    return NextResponse.json({
      schemaVersion: "1.0",
      generatedAtMs: now,
      count: ticks.length,
      ticks,
      storage: marketStorageMode(),
      safety: { mode: "read-only", executionEnabled: false },
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({
      error: "Tick history could not be read. Check PostgreSQL connectivity or local storage permissions.",
    }, { status: 500 });
  }
}

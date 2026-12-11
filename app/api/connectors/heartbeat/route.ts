import { NextRequest, NextResponse } from "next/server";
import { recordConnectorHeartbeat } from "@/lib/connector-heartbeats";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 }); }
  const adapterId = String(body.adapterId ?? "").trim().slice(0, 60);
  const broker = String(body.broker ?? "").trim().slice(0, 60);
  const authorization = request.headers.get("authorization") ?? "";
  const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const isTerminalBridge = adapterId === "mt4-bridge" || adapterId === "mt5-bridge";
  const expected = isTerminalBridge
    ? process.env.MT4_BRIDGE_TOKEN
    : process.env.CONNECTOR_INGEST_TOKEN;
  if (!expected) return NextResponse.json({ error: "Connector heartbeat authentication is not configured." }, { status: 503 });
  if (!safeEqual(supplied, expected)) return NextResponse.json({ error: "Unauthorized connector heartbeat." }, { status: 401 });
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(adapterId) ||
      !/^[a-zA-Z0-9][a-zA-Z0-9 _.-]*$/.test(broker)) {
    return NextResponse.json({ error: "Invalid adapterId or broker label." }, { status: 400 });
  }
  const result = await recordConnectorHeartbeat({ adapterId, broker, status: "connected" });
  return NextResponse.json({ accepted: true, ...result }, { headers: { "Cache-Control": "no-store" } });
}

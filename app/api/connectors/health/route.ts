import { NextRequest, NextResponse } from "next/server";
import { authorizeAgent } from "@/lib/agent-auth";
import { marketStorageMode, readConnectorHealth } from "@/lib/tick-history";
import { readConnectorHeartbeats } from "@/lib/connector-heartbeats";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const denied = authorizeAgent(request);
  if (denied) return denied;
  try {
    const [connectors, heartbeats] = await Promise.all([
      readConnectorHealth(), readConnectorHeartbeats(),
    ]);
    const counts = {
      active: connectors.filter((item) => item.status === "active").length,
      delayed: connectors.filter((item) => item.status === "delayed").length,
      stale: connectors.filter((item) => item.status === "stale").length,
      silent: connectors.filter((item) => item.status === "silent").length,
    };
    return NextResponse.json({
      schemaVersion: "1.0", generatedAtMs: Date.now(),
      storage: marketStorageMode(), connectorCount: connectors.length, counts,
      connectors, heartbeats,
      interpretation: "Quote status reflects last successfully persisted quote. Heartbeats reflect adapter process reports. A live process may legitimately have no ticks while a market is closed or a symbol is inactive.",
      safety: { mode: "read-only", executionEnabled: false },
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "Could not read connector health. Check database connectivity or local storage permissions." }, { status: 503 });
  }
}

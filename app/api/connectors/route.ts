import { NextResponse } from "next/server";
import { getConnectorManifests } from "@/lib/connectors/registry";

export const dynamic = "force-dynamic";

export async function GET() {
  const connectors = getConnectorManifests();
  return NextResponse.json({
    schemaVersion: "1.0",
    product: "Kelnix Universal Broker Connectivity",
    mode: "read-only",
    connectorCount: connectors.length,
    availableCount: connectors.filter((item) => item.status === "available").length,
    connectors,
    note: "Available means an adapter exists in this repository. Planned and broker-access-required entries are roadmap/catalog entries, not active connections.",
  }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}

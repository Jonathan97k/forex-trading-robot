import { NextResponse } from "next/server";
import { Pool } from "pg";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const databaseUrl = process.env.DATABASE_URL?.trim() || "";
  let database: "not_configured" | "connected" | "unavailable" = "not_configured";

  if (databaseUrl) {
    const pool = new Pool({
      connectionString: databaseUrl,
      max: 1,
      connectionTimeoutMillis: 4000,
      idleTimeoutMillis: 1000,
      ssl: process.env.DATABASE_SSL === "require" ? { rejectUnauthorized: true } : undefined,
    });
    try {
      await pool.query("SELECT 1");
      database = "connected";
    } catch {
      database = "unavailable";
    } finally {
      await pool.end().catch(() => undefined);
    }
  }

  const configured = {
    mt4Mt5Bridge: Boolean(process.env.MT4_BRIDGE_TOKEN?.trim()),
    aiAgent: Boolean(process.env.AI_AGENT_TOKEN?.trim()),
    geminiAgent: Boolean(process.env.GEMINI_API_KEY?.trim()),
    assistantRepairEnabled: process.env.ASSISTANT_REPAIR_ENABLED === "true",
    genericIngestion: Boolean(process.env.CONNECTOR_INGEST_TOKEN?.trim()),
    oanda: Boolean(process.env.OANDA_ACCOUNT_ID?.trim() && process.env.OANDA_API_TOKEN?.trim()),
    ctrader: Boolean(process.env.CTRADER_CLIENT_ID?.trim() && process.env.CTRADER_CLIENT_SECRET?.trim() && process.env.CTRADER_REDIRECT_URI?.trim()),
  };

  return NextResponse.json({
    generatedAt: new Date().toISOString(),
    runtime: { node: process.version, platform: process.platform },
    database,
    storage: databaseUrl ? "postgresql" : "local-jsonl",
    secrets: configured,
    safety: { valuesExposed: false, mode: "controlled-agent", arbitraryCodeExecution: false, tradingEnabled: false, repairEnabled: process.env.ASSISTANT_REPAIR_ENABLED === "true" },
  }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}

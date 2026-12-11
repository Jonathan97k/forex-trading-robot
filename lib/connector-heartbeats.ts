import { Pool, type PoolClient } from "pg";

const globals = globalThis as typeof globalThis & {
  __kelnixHeartbeatPool?: Pool;
  __kelnixHeartbeatReady?: Promise<void>;
  __kelnixHeartbeatLocal?: Map<string, { adapterId: string; broker: string; lastHeartbeatAtMs: number; status: string }>;
};
const local = globals.__kelnixHeartbeatLocal ?? new Map();
globals.__kelnixHeartbeatLocal = local;

function pool() {
  if (!process.env.DATABASE_URL) return null;
  if (!globals.__kelnixHeartbeatPool) {
    globals.__kelnixHeartbeatPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: Number(process.env.DATABASE_POOL_MAX || 10),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 8000,
      ssl: process.env.DATABASE_SSL === "require" ? { rejectUnauthorized: true } : undefined,
    });
  }
  return globals.__kelnixHeartbeatPool;
}
async function ensure(client: PoolClient) {
  if (!globals.__kelnixHeartbeatReady) {
    globals.__kelnixHeartbeatReady = client.query(`
      CREATE TABLE IF NOT EXISTS connector_heartbeats (
        adapter_id TEXT NOT NULL, broker TEXT NOT NULL, last_heartbeat_at_ms BIGINT NOT NULL,
        status TEXT NOT NULL, PRIMARY KEY (adapter_id, broker)
      )
    `).then(() => undefined).catch((error) => {
      globals.__kelnixHeartbeatReady = undefined; throw error;
    });
  }
  await globals.__kelnixHeartbeatReady;
}
export async function recordConnectorHeartbeat(input: {
  adapterId: string; broker: string; status: "connected" | "disconnected";
}) {
  const atMs = Date.now();
  const key = `${input.adapterId.toLowerCase()}|${input.broker.toLowerCase()}`;
  local.set(key, { ...input, lastHeartbeatAtMs: atMs });
  const db = pool();
  if (db) {
    const client = await db.connect();
    try {
      await ensure(client);
      await client.query(
        `INSERT INTO connector_heartbeats (adapter_id, broker, last_heartbeat_at_ms, status)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (adapter_id, broker) DO UPDATE SET
          last_heartbeat_at_ms=EXCLUDED.last_heartbeat_at_ms, status=EXCLUDED.status`,
        [input.adapterId, input.broker, atMs, input.status]);
    } finally { client.release(); }
  }
  return { adapterId: input.adapterId, broker: input.broker, lastHeartbeatAtMs: atMs };
}
export async function readConnectorHeartbeats() {
  const db = pool();
  if (!db) return [...local.values()].map((item) => {
    const ageMs = Math.max(0, Date.now() - item.lastHeartbeatAtMs);
    return { ...item, ageMs, status: ageMs <= 30000 ? "connected" : "missed" };
  });
  const client = await db.connect();
  try {
    await ensure(client);
    const result = await client.query(
      `SELECT adapter_id AS "adapterId", broker, last_heartbeat_at_ms AS "lastHeartbeatAtMs", status
       FROM connector_heartbeats`);
    return result.rows.map((row) => ({
      ...row, lastHeartbeatAtMs: Number(row.lastHeartbeatAtMs),
      ageMs: Math.max(0, Date.now() - Number(row.lastHeartbeatAtMs)),
      status: Date.now() - Number(row.lastHeartbeatAtMs) <= 30000 ? "connected" : "missed",
    }));
  } finally { client.release(); }
}

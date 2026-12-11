import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { Pool, type PoolClient } from "pg";
import type { BridgeQuote } from "@/lib/bridge-store";

export type StoredMarketTick = BridgeQuote & { id: string; adapterId: string };
export type ConnectorHealth = {
  adapterId: string; broker: string; lastQuoteAtMs: number; quoteCount: number;
  latestSymbol: string; ageMs: number; status: "active" | "delayed" | "stale" | "silent";
};

const globalHistory = globalThis as typeof globalThis & {
  __kelnixTickWrite?: Promise<void>;
  __kelnixLastTickSignature?: Map<string, string>;
  __kelnixPgPool?: Pool;
  __kelnixPgReady?: Promise<void>;
  __kelnixConnectorHealth?: Map<string, { adapterId: string; broker: string; lastQuoteAtMs: number; quoteCount: number; latestSymbol: string }>;
};
let writeQueue = globalHistory.__kelnixTickWrite ?? Promise.resolve();
globalHistory.__kelnixTickWrite = writeQueue;
const lastPersistedSignature = globalHistory.__kelnixLastTickSignature ?? new Map<string, string>();
globalHistory.__kelnixLastTickSignature = lastPersistedSignature;
const localHealth = globalHistory.__kelnixConnectorHealth ?? new Map();
globalHistory.__kelnixConnectorHealth = localHealth;

function historyPath() {
  return path.resolve(process.env.TICK_DATA_DIR || "./data", "ticks.jsonl");
}
function databaseEnabled() {
  return Boolean(process.env.DATABASE_URL?.trim());
}
function getPool() {
  if (!databaseEnabled()) return null;
  if (!globalHistory.__kelnixPgPool) {
    globalHistory.__kelnixPgPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: Number(process.env.DATABASE_POOL_MAX || 10),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 8000,
      ssl: process.env.DATABASE_SSL === "require" ? { rejectUnauthorized: false } : undefined,
    });
    globalHistory.__kelnixPgPool.on("error", (error) => console.error("Kelnix PostgreSQL pool error:", error.message));
  }
  return globalHistory.__kelnixPgPool;
}

async function ensureDatabase(client: PoolClient) {
  if (!globalHistory.__kelnixPgReady) {
    globalHistory.__kelnixPgReady = (async () => {
      await client.query(`
        CREATE TABLE IF NOT EXISTS market_ticks (
          id BIGSERIAL PRIMARY KEY, adapter_id TEXT NOT NULL, broker TEXT NOT NULL,
          symbol TEXT NOT NULL, instrument TEXT NOT NULL, bid DOUBLE PRECISION NOT NULL,
          ask DOUBLE PRECISION NOT NULL, broker_time_ms BIGINT, received_at_ms BIGINT NOT NULL,
          quote_type TEXT NOT NULL DEFAULT 'bid_ask'
        );
        CREATE INDEX IF NOT EXISTS market_ticks_instrument_time_idx ON market_ticks (instrument, received_at_ms DESC);
        CREATE INDEX IF NOT EXISTS market_ticks_broker_time_idx ON market_ticks (broker, received_at_ms DESC);
        CREATE TABLE IF NOT EXISTS latest_quotes (
          broker TEXT NOT NULL, instrument TEXT NOT NULL, adapter_id TEXT NOT NULL,
          symbol TEXT NOT NULL, bid DOUBLE PRECISION NOT NULL, ask DOUBLE PRECISION NOT NULL,
          broker_time_ms BIGINT, received_at_ms BIGINT NOT NULL,
          quote_type TEXT NOT NULL DEFAULT 'bid_ask', PRIMARY KEY (broker, instrument)
        );
        CREATE TABLE IF NOT EXISTS connector_health (
          adapter_id TEXT NOT NULL, broker TEXT NOT NULL, last_quote_at_ms BIGINT NOT NULL,
          quote_count BIGINT NOT NULL DEFAULT 0, latest_symbol TEXT NOT NULL, last_error TEXT,
          PRIMARY KEY (adapter_id, broker)
        );
      `);
    })().catch((error) => { globalHistory.__kelnixPgReady = undefined; throw error; });
  }
  await globalHistory.__kelnixPgReady;
}

function normalizeQuote(quote: BridgeQuote & { adapterId?: string }): StoredMarketTick {
  return { ...quote, adapterId: quote.adapterId || "legacy-feed",
    id: `${quote.broker}:${quote.pair}:${quote.receivedAtMs}:${Math.random().toString(36).slice(2, 8)}` };
}
function recordLocalHealth(tick: StoredMarketTick) {
  const key = `${tick.adapterId.toLowerCase()}|${tick.broker.toLowerCase()}`;
  const previous = localHealth.get(key);
  localHealth.set(key, { adapterId: tick.adapterId, broker: tick.broker,
    lastQuoteAtMs: Math.max(previous?.lastQuoteAtMs ?? 0, tick.receivedAtMs),
    quoteCount: (previous?.quoteCount ?? 0) + 1, latestSymbol: tick.symbol });
}
async function appendPostgres(ticks: StoredMarketTick[]) {
  const pool = getPool();
  if (!pool) throw new Error("DATABASE_URL is not configured.");
  const client = await pool.connect();
  try {
    await ensureDatabase(client);
    await client.query("BEGIN");
    for (const tick of ticks) {
      await client.query(
        `INSERT INTO market_ticks (adapter_id, broker, symbol, instrument, bid, ask, broker_time_ms, received_at_ms, quote_type)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [tick.adapterId, tick.broker, tick.symbol, tick.pair, tick.bid, tick.ask, tick.brokerTimeMs, tick.receivedAtMs, tick.quoteType ?? "bid_ask"]);
      await client.query(
        `INSERT INTO latest_quotes (broker, instrument, adapter_id, symbol, bid, ask, broker_time_ms, received_at_ms, quote_type)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (broker, instrument) DO UPDATE SET adapter_id=EXCLUDED.adapter_id,
          symbol=EXCLUDED.symbol, bid=EXCLUDED.bid, ask=EXCLUDED.ask,
          broker_time_ms=EXCLUDED.broker_time_ms, received_at_ms=EXCLUDED.received_at_ms,
          quote_type=EXCLUDED.quote_type
         WHERE EXCLUDED.received_at_ms >= latest_quotes.received_at_ms`,
        [tick.broker, tick.pair, tick.adapterId, tick.symbol, tick.bid, tick.ask, tick.brokerTimeMs, tick.receivedAtMs, tick.quoteType ?? "bid_ask"]);
      await client.query(
        `INSERT INTO connector_health (adapter_id, broker, last_quote_at_ms, quote_count, latest_symbol)
         VALUES ($1,$2,$3,1,$4)
         ON CONFLICT (adapter_id, broker) DO UPDATE SET
          last_quote_at_ms=GREATEST(connector_health.last_quote_at_ms, EXCLUDED.last_quote_at_ms),
          quote_count=connector_health.quote_count+1,
          latest_symbol=CASE WHEN EXCLUDED.last_quote_at_ms >= connector_health.last_quote_at_ms
            THEN EXCLUDED.latest_symbol ELSE connector_health.latest_symbol END,
          last_error=NULL`,
        [tick.adapterId, tick.broker, tick.receivedAtMs, tick.symbol]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally { client.release(); }
}

export async function appendMarketTicks(quotes: Array<BridgeQuote & { adapterId?: string }>): Promise<void> {
  if (!quotes.length) return;
  const ticks = quotes.map(normalizeQuote);
  const operation = writeQueue.then(async () => {
    if (databaseEnabled()) await appendPostgres(ticks);
    else {
      const target = historyPath();
      await mkdir(path.dirname(target), { recursive: true });
      const lines: string[] = [];
      for (const tick of ticks) {
        if (tick.brokerTimeMs !== null) {
          const key = `${tick.adapterId.toLowerCase()}:${tick.broker.toLowerCase()}:${tick.pair}`;
          const signature = `${tick.brokerTimeMs}|${tick.bid}|${tick.ask}|${tick.quoteType ?? "bid_ask"}`;
          if (lastPersistedSignature.get(key) === signature) continue;
          lastPersistedSignature.set(key, signature);
        }
        lines.push(JSON.stringify(tick));
      }
      if (lines.length) await appendFile(target, lines.join("\n") + "\n", { encoding: "utf8", mode: 0o600 });
    }
    for (const tick of ticks) recordLocalHealth(tick);
  });
  writeQueue = operation.catch(() => undefined);
  globalHistory.__kelnixTickWrite = writeQueue;
  await operation;
}
export async function appendMarketTick(quote: BridgeQuote & { adapterId?: string }): Promise<void> {
  await appendMarketTicks([quote]);
}

async function readLocalHistoryRows(): Promise<StoredMarketTick[]> {
  let raw: string;
  try { raw = await readFile(historyPath(), "utf8"); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const rows: StoredMarketTick[] = [];
  for (const line of raw.split("\n")) {
    if (!line) continue;
    try {
      const row = JSON.parse(line) as StoredMarketTick;
      rows.push({
        ...row,
        adapterId: row.adapterId || "legacy-feed",
        id: row.id || `${row.broker}:${row.pair}:${row.receivedAtMs}`,
      });
    } catch { /* Ignore malformed or partial lines. */ }
  }
  return rows;
}

export async function readMarketTicks(options: {
  sinceMs?: number; untilMs?: number; broker?: string; pair?: string; adapterId?: string; limit?: number;
} = {}): Promise<StoredMarketTick[]> {
  await writeQueue;
  const limit = Math.min(10000, Math.max(1, options.limit ?? 1000));
  if (databaseEnabled()) {
    const pool = getPool();
    if (!pool) return [];
    const client = await pool.connect();
    try {
      await ensureDatabase(client);
      const values: unknown[] = [];
      const where: string[] = [];
      const add = (clause: string, value: unknown) => { values.push(value); where.push(clause.replace("?", `$${values.length}`)); };
      if (options.sinceMs !== undefined) add("received_at_ms >= ?", options.sinceMs);
      if (options.untilMs !== undefined) add("received_at_ms <= ?", options.untilMs);
      if (options.broker) add("LOWER(broker) = LOWER(?)", options.broker);
      if (options.pair) add("UPPER(instrument) = UPPER(?)", options.pair);
      if (options.adapterId) add("adapter_id = ?", options.adapterId);
      values.push(limit);
      const result = await client.query(
        `SELECT id::text, adapter_id AS "adapterId", broker, symbol, instrument AS pair, bid, ask,
          broker_time_ms AS "brokerTimeMs", received_at_ms AS "receivedAtMs", quote_type AS "quoteType"
         FROM market_ticks ${where.length ? "WHERE " + where.join(" AND ") : ""}
         ORDER BY received_at_ms DESC, id DESC LIMIT $${values.length}`, values);
      return result.rows.map((row) => ({ ...row, bid: Number(row.bid), ask: Number(row.ask),
        brokerTimeMs: row.brokerTimeMs == null ? null : Number(row.brokerTimeMs),
        receivedAtMs: Number(row.receivedAtMs) })) as StoredMarketTick[];
    } finally { client.release(); }
  }
  const rows = await readLocalHistoryRows();
  const results: StoredMarketTick[] = [];
  for (let i = rows.length - 1; i >= 0 && results.length < limit; i--) {
    const tick = rows[i];
    if (options.sinceMs !== undefined && tick.receivedAtMs < options.sinceMs) continue;
    if (options.untilMs !== undefined && tick.receivedAtMs > options.untilMs) continue;
    if (options.broker && tick.broker.toLowerCase() !== options.broker.toLowerCase()) continue;
    if (options.pair && tick.pair.toUpperCase() !== options.pair.toUpperCase()) continue;
    if (options.adapterId && tick.adapterId !== options.adapterId) continue;
    results.push(tick);
  }
  return results.reverse();
}

export async function readLatestMarketQuotes(): Promise<BridgeQuote[]> {
  await writeQueue;
  if (databaseEnabled()) {
    const pool = getPool();
    if (!pool) return [];
    const client = await pool.connect();
    try {
      await ensureDatabase(client);
      const result = await client.query(
        `SELECT broker, adapter_id AS "adapterId", symbol, instrument AS pair, bid, ask,
          received_at_ms AS "receivedAtMs", quote_type AS "quoteType"
         FROM latest_quotes ORDER BY broker, instrument`);
      return result.rows.map((row) => ({ ...row, bid: Number(row.bid), ask: Number(row.ask),
        brokerTimeMs: row.brokerTimeMs == null ? null : Number(row.brokerTimeMs),
        receivedAtMs: Number(row.receivedAtMs) })) as BridgeQuote[];
    } finally { client.release(); }
  }
  const history = await readLocalHistoryRows();
  const latest = new Map<string, BridgeQuote>();
  for (const tick of history) {
    const key = `${tick.broker.toLowerCase()}|${tick.pair.toUpperCase()}`;
    const previous = latest.get(key);
    if (!previous || tick.receivedAtMs >= previous.receivedAtMs) latest.set(key, tick);
  }
  const { getBridgeQuotes } = await import("@/lib/bridge-store");
  for (const quote of getBridgeQuotes()) {
    const key = `${quote.broker.toLowerCase()}|${quote.pair.toUpperCase()}`;
    const previous = latest.get(key);
    if (!previous || quote.receivedAtMs >= previous.receivedAtMs) latest.set(key, quote);
  }
  return [...latest.values()];
}

function healthStatus(ageMs: number): ConnectorHealth["status"] {
  if (ageMs <= 5000) return "active";
  if (ageMs <= 30000) return "delayed";
  if (ageMs <= 120000) return "stale";
  return "silent";
}
export async function readConnectorHealth(): Promise<ConnectorHealth[]> {
  await writeQueue;
  const now = Date.now();
  let records: Array<{ adapterId: string; broker: string; lastQuoteAtMs: number; quoteCount: number; latestSymbol: string }> = [];
  if (databaseEnabled()) {
    const pool = getPool();
    if (!pool) return [];
    const client = await pool.connect();
    try {
      await ensureDatabase(client);
      const result = await client.query(
        `SELECT adapter_id AS "adapterId", broker, last_quote_at_ms AS "lastQuoteAtMs",
          quote_count AS "quoteCount", latest_symbol AS "latestSymbol" FROM connector_health ORDER BY broker, adapter_id`);
      records = result.rows.map((row) => ({ ...row, lastQuoteAtMs: Number(row.lastQuoteAtMs), quoteCount: Number(row.quoteCount) }));
    } finally { client.release(); }
  } else {
    const fromJournal = new Map<string, { adapterId: string; broker: string; lastQuoteAtMs: number; quoteCount: number; latestSymbol: string }>();
    for (const tick of await readLocalHistoryRows()) {
      const key = `${tick.adapterId.toLowerCase()}|${tick.broker.toLowerCase()}`;
      const previous = fromJournal.get(key);
      fromJournal.set(key, {
        adapterId: tick.adapterId, broker: tick.broker,
        lastQuoteAtMs: Math.max(previous?.lastQuoteAtMs ?? 0, tick.receivedAtMs),
        quoteCount: (previous?.quoteCount ?? 0) + 1,
        latestSymbol: !previous || tick.receivedAtMs >= previous.lastQuoteAtMs ? tick.symbol : previous.latestSymbol,
      });
    }
    for (const [key, value] of localHealth) {
      const previous = fromJournal.get(key);
      if (!previous || value.lastQuoteAtMs > previous.lastQuoteAtMs) fromJournal.set(key, value);
    }
    records = [...fromJournal.values()];
  }
  return records.map((record) => {
    const ageMs = Math.max(0, now - record.lastQuoteAtMs);
    return { ...record, ageMs, status: healthStatus(ageMs) };
  });
}
export function marketStorageMode() {
  return databaseEnabled() ? "postgresql" : "local-jsonl";
}

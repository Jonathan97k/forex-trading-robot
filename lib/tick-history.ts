import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { BridgeQuote } from "@/lib/bridge-store";

export type HistoricalTick = BridgeQuote & { id: string };

const globalHistory = globalThis as typeof globalThis & {
  __kelnixTickWrite?: Promise<void>;
  __kelnixLastTickSignature?: Map<string, string>;
};
let writeQueue = globalHistory.__kelnixTickWrite ?? Promise.resolve();
globalHistory.__kelnixTickWrite = writeQueue;
const lastPersistedSignature = globalHistory.__kelnixLastTickSignature ?? new Map<string, string>();
globalHistory.__kelnixLastTickSignature = lastPersistedSignature;

function historyPath() {
  return path.resolve(process.env.TICK_DATA_DIR || "./data", "ticks.jsonl");
}

/** Append-only local research journal. Use a persistent local disk; serverless disks are ephemeral. */
export async function appendMarketTick(quote: BridgeQuote): Promise<void> {
  const record: HistoricalTick = {
    ...quote,
    id: `${quote.broker}:${quote.pair}:${quote.receivedAtMs}:${Math.random().toString(36).slice(2, 8)}`,
  };
  const target = historyPath();
  const operation = writeQueue.then(async () => {
    // Avoid counting repeated polling responses as independent provider ticks.
    if (quote.brokerTimeMs !== null) {
      const key = `${quote.broker.toLowerCase()}:${quote.pair}`;
      const signature = `${quote.brokerTimeMs}|${quote.bid}|${quote.ask}|${quote.quoteType ?? "bid_ask"}`;
      if (lastPersistedSignature.get(key) === signature) return;
      await mkdir(path.dirname(target), { recursive: true });
      await appendFile(target, JSON.stringify(record) + "\n", { encoding: "utf8", mode: 0o600 });
      lastPersistedSignature.set(key, signature);
      return;
    }
    await mkdir(path.dirname(target), { recursive: true });
    await appendFile(target, JSON.stringify(record) + "\n", { encoding: "utf8", mode: 0o600 });
  });
  writeQueue = operation.catch(() => undefined);
  globalHistory.__kelnixTickWrite = writeQueue;
  await operation;
}

export async function readMarketTicks(options: {
  sinceMs?: number;
  untilMs?: number;
  broker?: string;
  pair?: string;
  limit?: number;
} = {}): Promise<HistoricalTick[]> {
  await writeQueue;
  let raw: string;
  try {
    raw = await readFile(historyPath(), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const limit = Math.min(10000, Math.max(1, options.limit ?? 1000));
  const lines = raw.split("\n");
  const results: HistoricalTick[] = [];
  // Scan newest-first to bound memory returned to callers.
  for (let i = lines.length - 1; i >= 0 && results.length < limit; i--) {
    if (!lines[i]) continue;
    try {
      const tick = JSON.parse(lines[i]) as HistoricalTick;
      if (options.sinceMs !== undefined && tick.receivedAtMs < options.sinceMs) continue;
      if (options.untilMs !== undefined && tick.receivedAtMs > options.untilMs) continue;
      if (options.broker && tick.broker.toLowerCase() !== options.broker.toLowerCase()) continue;
      if (options.pair && tick.pair.toUpperCase() !== options.pair.toUpperCase()) continue;
      results.push(tick);
    } catch {
      // Ignore a malformed or partially-written line and continue reading.
    }
  }
  return results.reverse();
}

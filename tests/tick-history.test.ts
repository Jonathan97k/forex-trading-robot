import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { appendMarketTicks, readConnectorHealth, readMarketTicks } from "../lib/tick-history";

const globals = globalThis as typeof globalThis & {
  __kelnixTickWrite?: Promise<void>;
  __kelnixLastTickSignature?: Map<string, string>;
  __kelnixConnectorHealth?: Map<string, unknown>;
  __kelnixHealthRebuilt?: boolean;
  __kelnixLatestRebuilt?: boolean;
};
let dataDir = "";
let previousDataDir: string | undefined;
let previousDatabaseUrl: string | undefined;

beforeEach(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), "kelnix-market-tests-"));
  previousDataDir = process.env.TICK_DATA_DIR;
  previousDatabaseUrl = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  process.env.TICK_DATA_DIR = dataDir;
  globals.__kelnixTickWrite = Promise.resolve();
  globals.__kelnixLastTickSignature?.clear();
  globals.__kelnixConnectorHealth?.clear();
  globals.__kelnixHealthRebuilt = false;
  globals.__kelnixLatestRebuilt = false;
});

afterEach(async () => {
  if (previousDataDir === undefined) delete process.env.TICK_DATA_DIR;
  else process.env.TICK_DATA_DIR = previousDataDir;
  if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = previousDatabaseUrl;
  await rm(dataDir, { recursive: true, force: true });
});

function quote(adapterId: string, broker: string, receivedAtMs: number) {
  return {
    adapterId, broker, symbol: "EURUSD", pair: "EURUSD",
    bid: 1.1, ask: 1.1001, brokerTimeMs: receivedAtMs,
    receivedAtMs, quoteType: "bid_ask" as const,
  };
}

test("stores and filters observations by adapter and broker independently", async () => {
  const now = Date.now();
  await appendMarketTicks([
    quote("mt5-bridge", "Broker-A", now),
    quote("mt4-bridge", "Broker-A", now + 1),
    quote("mt5-bridge", "Broker-B", now + 2),
  ]);

  const mt5 = await readMarketTicks({ adapterId: "mt5-bridge", limit: 20 });
  const brokerA = await readMarketTicks({ broker: "broker-a", limit: 20 });
  assert.equal(mt5.length, 2);
  assert.equal(brokerA.length, 2);
  assert.deepEqual(new Set(mt5.map((row) => row.broker)), new Set(["Broker-A", "Broker-B"]));
});

test("deduplicates repeated broker-time quote signatures in local JSONL mode", async () => {
  const observation = quote("mt5-bridge", "Broker-A", 123456789);
  await appendMarketTicks([observation, observation]);
  const rows = await readMarketTicks({ limit: 20 });
  assert.equal(rows.length, 1);
});

test("reports quote health separately for each adapter and broker pair", async () => {
  const now = Date.now();
  await appendMarketTicks([
    quote("mt5-bridge", "Broker-A", now),
    quote("mt4-bridge", "Broker-A", now),
  ]);
  const health = await readConnectorHealth();
  assert.equal(health.length, 2);
  assert.ok(health.every((item) => item.status === "active"));
  assert.deepEqual(new Set(health.map((item) => item.adapterId)), new Set(["mt4-bridge", "mt5-bridge"]));
});

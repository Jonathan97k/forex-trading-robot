import assert from "node:assert/strict";
import { test } from "node:test";
import { compareExecutableQuotes } from "../lib/arbitrage-engine";

const now = 1_800_000_000_000;
const quote = (broker: string, bid: number, ask: number, receivedAtMs = now, quoteType: "bid_ask" | "indicative" = "bid_ask") => ({
  broker, pair: "EUR/USD", bid, ask, receivedAtMs, quoteType,
});

test("calculates both executable directions using bid and ask", () => {
  const result = compareExecutableQuotes([
    quote("A", 1.0998, 1.1000),
    quote("B", 1.1005, 1.1007),
  ], now, 5000, 250, { commissionPerSide: 0, slippagePerSide: 0 });
  assert.equal(result.length, 1);
  assert.equal(result[0].direction, "buyA_sellB");
  assert.ok(Math.abs(result[0].grossEdge - 0.0005) < 1e-12);
  assert.equal(result[0].netEdge, result[0].grossEdge);
});

test("subtracts commission and slippage for both legs", () => {
  const result = compareExecutableQuotes([
    quote("A", 1.0998, 1.1000),
    quote("B", 1.1005, 1.1007),
  ], now, 5000, 250, { commissionPerSide: 0.0001, slippagePerSide: 0.0001 });
  assert.equal(result[0].totalEstimatedCosts, 0.0004);
  assert.ok(Math.abs((result[0].netEdge ?? 0) - 0.0001) < 1e-12);
  assert.equal(result[0].signal, "observed_net_edge");
});

test("does not produce an opportunity when quote timestamps are too far apart", () => {
  const result = compareExecutableQuotes([
    quote("A", 1.0998, 1.1000),
    quote("B", 1.1005, 1.1007, now - 251),
  ], now, 5000, 250, { commissionPerSide: 0, slippagePerSide: 0 });
  assert.equal(result.length, 0);
});

test("excludes indicative, stale, future, and invalid quotes", () => {
  const result = compareExecutableQuotes([
    quote("A", 1.0998, 1.1000),
    quote("B", 1.1005, 1.1007),
    quote("C", 1.2, 1.1),
    quote("D", 1.1005, 1.1007, now, "indicative"),
    quote("E", 1.1005, 1.1007, now - 6000),
    quote("F", 1.1005, 1.1007, now + 1),
  ], now, 5000, 250, { commissionPerSide: 0, slippagePerSide: 0 });
  assert.equal(result.length, 1);
  assert.equal(result[0].brokerA, "A");
  assert.equal(result[0].brokerB, "B");
});

test("never reports a net edge when costs are not configured", () => {
  const result = compareExecutableQuotes([
    quote("A", 1.0998, 1.1000),
    quote("B", 1.1005, 1.1007),
  ], now, 5000, 250);
  assert.equal(result[0].signal, "costs_unconfigured");
  assert.equal(result[0].netEdge, null);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeLatencyDifferences } from "../lib/latency-arbitrage";

const now = 1_800_000_000_000;
const q = (broker: string, bid: number, ask: number, receivedAtMs: number, quoteType: "bid_ask" | "indicative" = "bid_ask") => ({
  broker, adapterId: broker.toLowerCase(), pair: "EUR/USD", symbol: "EURUSD",
  bid, ask, receivedAtMs, brokerTimeMs: receivedAtMs, quoteType,
});

test("detects a delayed bid/ask quote against a fresh reference without requiring equal timestamps", () => {
  const result = analyzeLatencyDifferences([
    q("Fast", 1.1010, 1.1012, now),
    q("Slow", 1.0998, 1.1000, now - 800),
  ], now, { maxReferenceAgeMs: 1500, minReceiveGapMs: 250, maxLaggingAgeMs: 15000, estimatedRoundTripCosts: 0.0002 });
  assert.equal(result.length, 1);
  assert.equal(result[0].classification, "potential_net_edge");
  assert.equal(result[0].fasterBroker, "Fast");
  assert.equal(result[0].slowerBroker, "Slow");
  assert.equal(result[0].receiveTimeGapMs, 800);
  assert.ok((result[0].estimatedNetEdge ?? 0) > 0);
});

test("never labels an indicative feed as executable", () => {
  const result = analyzeLatencyDifferences([
    q("Fast", 1.1010, 1.1012, now),
    q("Deriv", 1.0998, 1.0998, now - 800, "indicative"),
  ], now, { maxReferenceAgeMs: 1500, minReceiveGapMs: 250, maxLaggingAgeMs: 15000, estimatedRoundTripCosts: 0 });
  assert.equal(result[0].classification, "indicative_divergence");
  assert.equal(result[0].executableData, false);
});

test("ignores stale references and quotes below the minimum receive-time gap", () => {
  const tooOld = analyzeLatencyDifferences([
    q("Fast", 1.1010, 1.1012, now - 2000),
    q("Slow", 1.0998, 1.1000, now - 2800),
  ], now, { maxReferenceAgeMs: 1500, minReceiveGapMs: 250, maxLaggingAgeMs: 15000 });
  assert.equal(tooOld.length, 0);
  const tooClose = analyzeLatencyDifferences([
    q("Fast", 1.1010, 1.1012, now),
    q("Slow", 1.0998, 1.1000, now - 100),
  ], now, { maxReferenceAgeMs: 1500, minReceiveGapMs: 250, maxLaggingAgeMs: 15000 });
  assert.equal(tooClose.length, 0);
});

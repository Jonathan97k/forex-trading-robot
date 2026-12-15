import type { BridgeQuote } from "@/lib/bridge-store";

export type LatencyObservation = {
  pair: string;
  fasterBroker: string;
  slowerBroker: string;
  fasterAdapterId: string;
  slowerAdapterId: string;
  fasterQuoteType: "bid_ask" | "indicative";
  slowerQuoteType: "bid_ask" | "indicative";
  fasterAgeMs: number;
  slowerAgeMs: number;
  receiveTimeGapMs: number;
  fasterBid: number;
  fasterAsk: number;
  slowerBid: number;
  slowerAsk: number;
  buySlowSellFast: number;
  buyFastSellSlow: number;
  grossEdge: number;
  estimatedCosts: number | null;
  estimatedNetEdge: number | null;
  classification: "indicative_divergence" | "delayed_quote_divergence" | "potential_net_edge" | "no_positive_cross";
  executableData: boolean;
};

export function analyzeLatencyDifferences(
  quotes: BridgeQuote[],
  nowMs: number,
  options: {
    maxReferenceAgeMs: number;
    minReceiveGapMs: number;
    maxLaggingAgeMs: number;
    estimatedRoundTripCosts?: number;
  },
): LatencyObservation[] {
  const valid = quotes.filter((q) =>
    q.broker.trim() && q.pair.trim() &&
    Number.isFinite(q.bid) && Number.isFinite(q.ask) &&
    q.bid > 0 && q.ask >= q.bid &&
    Number.isFinite(q.receivedAtMs) && q.receivedAtMs <= nowMs &&
    nowMs - q.receivedAtMs <= options.maxLaggingAgeMs
  );
  const byPair = new Map<string, BridgeQuote[]>();
  for (const quote of valid) {
    const pair = quote.pair.trim().toUpperCase();
    const group = byPair.get(pair) ?? [];
    group.push(quote);
    byPair.set(pair, group);
  }

  const observations: LatencyObservation[] = [];
  for (const [pair, group] of byPair) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i];
        const b = group[j];
        if (a.broker.toLowerCase() === b.broker.toLowerCase()) continue;
        const aAge = nowMs - a.receivedAtMs;
        const bAge = nowMs - b.receivedAtMs;
        const faster = a.receivedAtMs >= b.receivedAtMs ? a : b;
        const slower = faster === a ? b : a;
        const fasterAgeMs = nowMs - faster.receivedAtMs;
        const slowerAgeMs = nowMs - slower.receivedAtMs;
        const receiveTimeGapMs = slower.receivedAtMs - faster.receivedAtMs;
        if (fasterAgeMs > options.maxReferenceAgeMs ||
            receiveTimeGapMs < options.minReceiveGapMs) continue;

        const buySlowSellFast = faster.bid - slower.ask;
        const buyFastSellSlow = slower.bid - faster.ask;
        const grossEdge = Math.max(0, buySlowSellFast, buyFastSellSlow);
        const executableData =
          faster.quoteType === "bid_ask" && slower.quoteType === "bid_ask";
        const estimatedCosts = options.estimatedRoundTripCosts;
        const estimatedNetEdge = estimatedCosts === undefined
          ? null : grossEdge - estimatedCosts;
        let classification: LatencyObservation["classification"] =
          !executableData ? "indicative_divergence" :
          grossEdge <= 0 ? "no_positive_cross" :
          estimatedNetEdge !== null && estimatedNetEdge > 0 ? "potential_net_edge" :
          "delayed_quote_divergence";

        observations.push({
          pair, fasterBroker: faster.broker, slowerBroker: slower.broker,
          fasterAdapterId: faster.adapterId ?? "legacy-feed",
          slowerAdapterId: slower.adapterId ?? "legacy-feed",
          fasterQuoteType: faster.quoteType ?? "indicative",
          slowerQuoteType: slower.quoteType ?? "indicative",
          fasterAgeMs, slowerAgeMs, receiveTimeGapMs,
          fasterBid: faster.bid, fasterAsk: faster.ask,
          slowerBid: slower.bid, slowerAsk: slower.ask,
          buySlowSellFast, buyFastSellSlow, grossEdge,
          estimatedCosts: estimatedCosts ?? null, estimatedNetEdge,
          classification, executableData,
        });
      }
    }
  }
  return observations.sort((a, b) =>
    (b.estimatedNetEdge ?? b.grossEdge) - (a.estimatedNetEdge ?? a.grossEdge)
  );
}

export type ExecutableQuote = {
  broker: string;
  pair: string;
  bid: number;
  ask: number;
  receivedAtMs: number;
  quoteType?: "bid_ask" | "indicative";
};

export type OpportunityCosts = {
  commissionPerSide: number;
  slippagePerSide: number;
};

export type Opportunity = {
  pair: string;
  brokerA: string;
  brokerB: string;
  direction: "buyA_sellB" | "buyB_sellA" | "none";
  buyA_sellB: number;
  buyB_sellA: number;
  grossEdge: number;
  totalEstimatedCosts: number | null;
  netEdge: number | null;
  signal: "costs_unconfigured" | "no_net_edge" | "observed_net_edge";
  ageAMs: number;
  ageBMs: number;
  timestampSkewMs: number;
};

export function compareExecutableQuotes(
  quotes: ExecutableQuote[],
  nowMs: number,
  maxAgeMs: number,
  maxSkewMs: number,
  costs?: OpportunityCosts,
): Opportunity[] {
  const valid = quotes.filter((q) =>
    q.quoteType !== "indicative" &&
    q.broker.trim().length > 0 &&
    q.pair.trim().length > 0 &&
    Number.isFinite(q.bid) && Number.isFinite(q.ask) &&
    q.bid > 0 && q.ask >= q.bid &&
    Number.isFinite(q.receivedAtMs) &&
    q.receivedAtMs <= nowMs &&
    nowMs - q.receivedAtMs <= maxAgeMs
  );
  const groups = new Map<string, ExecutableQuote[]>();
  for (const quote of valid) {
    const key = quote.pair.trim().toUpperCase();
    const group = groups.get(key) ?? [];
    group.push(quote);
    groups.set(key, group);
  }

  const output: Opportunity[] = [];
  for (const [pair, group] of groups) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i];
        const b = group[j];
        if (a.broker.toLowerCase() === b.broker.toLowerCase()) continue;
        const ageAMs = nowMs - a.receivedAtMs;
        const ageBMs = nowMs - b.receivedAtMs;
        const timestampSkewMs = Math.abs(a.receivedAtMs - b.receivedAtMs);
        if (timestampSkewMs > maxSkewMs) continue;

        const buyA_sellB = b.bid - a.ask;
        const buyB_sellA = a.bid - b.ask;
        const direction = buyA_sellB > buyB_sellA && buyA_sellB > 0
          ? "buyA_sellB"
          : buyB_sellA > 0
            ? "buyB_sellA"
            : "none";
        const grossEdge = Math.max(0, buyA_sellB, buyB_sellA);
        const costsConfigured = costs !== undefined;
        const totalEstimatedCosts = costsConfigured
          ? 2 * (costs.commissionPerSide + costs.slippagePerSide)
          : null;
        const netEdge = totalEstimatedCosts === null
          ? null
          : grossEdge - totalEstimatedCosts;
        output.push({
          pair, brokerA: a.broker, brokerB: b.broker, direction,
          buyA_sellB, buyB_sellA, grossEdge, totalEstimatedCosts, netEdge,
          signal: netEdge === null
            ? "costs_unconfigured"
            : netEdge > 0
              ? "observed_net_edge"
              : "no_net_edge",
          ageAMs, ageBMs, timestampSkewMs,
        });
      }
    }
  }
  return output.sort((a, b) => (b.netEdge ?? b.grossEdge) - (a.netEdge ?? a.grossEdge));
}

export function parseNonNegativeCost(value: string | null): number | undefined {
  if (value === null || value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

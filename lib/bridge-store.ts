export type BridgeQuote = {
  broker: string;
  adapterId?: string;
  symbol: string;
  pair: string;
  bid: number;
  ask: number;
  brokerTimeMs: number | null;
  receivedAtMs: number;
  quoteType?: "bid_ask" | "indicative";
};

type BridgeStore = Map<string, BridgeQuote>;
const globalStore = globalThis as typeof globalThis & { __forexBridgeQuotes?: BridgeStore };
const quotes = globalStore.__forexBridgeQuotes ?? new Map<string, BridgeQuote>();
globalStore.__forexBridgeQuotes = quotes;

export function upsertBridgeQuote(quote: BridgeQuote) {
  quotes.set(`${quote.broker.toLowerCase()}:${quote.pair}`, quote);
}

export function getBridgeQuotes() {
  return [...quotes.values()].sort(
    (a, b) => a.broker.localeCompare(b.broker) || a.pair.localeCompare(b.pair),
  );
}

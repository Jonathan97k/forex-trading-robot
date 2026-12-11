import { NextResponse } from "next/server";
import { upsertBridgeQuote } from "@/lib/bridge-store";
import { appendMarketTick } from "@/lib/tick-history";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const instruments = ["EUR_USD", "GBP_USD", "USD_JPY", "AUD_USD"] as const;

type OandaLevel = { price: string; liquidity?: string };
type OandaPrice = {
  instrument: string;
  time?: string;
  status?: string;
  bids?: OandaLevel[];
  asks?: OandaLevel[];
  closeoutBid?: string;
  closeoutAsk?: string;
};

export async function GET() {
  const token = process.env.OANDA_API_TOKEN;
  const accountId = process.env.OANDA_ACCOUNT_ID;
  const environment = process.env.OANDA_ENV === "live" ? "live" : "practice";

  if (!token || !accountId) {
    return NextResponse.json({
      configured: false,
      provider: "OANDA",
      environment,
      prices: [],
      message: "Add OANDA_ACCOUNT_ID and OANDA_API_TOKEN in server environment variables.",
    }, { status: 200, headers: { "Cache-Control": "no-store" } });
  }

  const baseUrl = environment === "live"
    ? "https://api-fxtrade.oanda.com"
    : "https://api-fxpractice.oanda.com";

  try {
    const url = new URL(`/v3/accounts/${encodeURIComponent(accountId)}/pricing`, baseUrl);
    url.searchParams.set("instruments", instruments.join(","));

    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      const safeMessage = response.status === 401
        ? "OANDA rejected the API token. Check the practice token and account."
        : response.status === 403
          ? "OANDA denied this account's pricing request. Check API access and account permissions."
          : `OANDA pricing request failed (HTTP ${response.status}).`;
      return NextResponse.json({
        configured: true,
        provider: "OANDA",
        environment,
        prices: [],
        error: safeMessage,
      }, { status: 502, headers: { "Cache-Control": "no-store" } });
    }

    const payload = await response.json() as { prices?: OandaPrice[] };
    const receivedAtMs = Date.now();
    const prices = (payload.prices ?? []).map((item) => ({
      pair: item.instrument.replace("_", "/"),
      instrument: item.instrument,
      bid: item.bids?.[0]?.price ? Number(item.bids[0].price) : Number.NaN,
      ask: item.asks?.[0]?.price ? Number(item.asks[0].price) : Number.NaN,
      bidLiquidity: item.bids?.[0]?.liquidity ? Number(item.bids[0].liquidity) : null,
      askLiquidity: item.asks?.[0]?.liquidity ? Number(item.asks[0].liquidity) : null,
      time: item.time ?? new Date().toISOString(),
      status: item.status ?? "unknown",
    })).filter((item) => item.status === "tradeable" && Number.isFinite(item.bid) && Number.isFinite(item.ask));

    await Promise.all(prices.map(async (price) => {
      const quote = {
        broker: "OANDA", adapterId: "oanda-rest", symbol: price.instrument, pair: price.pair,
        bid: price.bid, ask: price.ask,
        brokerTimeMs: Number.isFinite(Date.parse(price.time)) ? Date.parse(price.time) : null,
        receivedAtMs, quoteType: "bid_ask" as const,
      };
      await appendMarketTick(quote);
      upsertBridgeQuote(quote);
    }));

    return NextResponse.json({
      configured: true,
      provider: "OANDA",
      environment,
      receivedAt: new Date(receivedAtMs).toISOString(),
      prices,
    }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({
      configured: true,
      provider: "OANDA",
      environment,
      prices: [],
      error: "Could not reach OANDA. Check connectivity and try again.",
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}

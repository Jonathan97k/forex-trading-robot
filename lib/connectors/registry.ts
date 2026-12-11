import type { ConnectorManifest } from "@/lib/connectors/types";

/**
 * The catalog is explicit: "planned" means the adapter is not implemented
 * yet and must never be presented as a working connection.
 */
const manifests: ConnectorManifest[] = [
  {
    id: "mt4-bridge",
    name: "MetaTrader 4",
    kind: "mt4",
    status: "available",
    description: "Read-only Expert Advisor bridge for brokers that provide MT4 but no public API.",
    requirements: ["MT4 terminal", "Kelnix MT4 Expert Advisor", "Bridge ingestion token"],
  },
  {
    id: "mt5-bridge",
    name: "MetaTrader 5",
    kind: "mt5",
    status: "available",
    description: "Read-only Expert Advisor bridge for brokers that provide MT5 but no public API.",
    requirements: ["MT5 terminal", "Kelnix MT5 Expert Advisor", "Bridge ingestion token"],
  },
  {
    id: "oanda-rest",
    name: "OANDA v20",
    kind: "rest",
    status: "available",
    description: "Server-side REST pricing connector.",
    requirements: ["OANDA account ID", "OANDA API token"],
  },
  {
    id: "deriv-public",
    name: "Deriv public feed",
    kind: "websocket",
    status: "available",
    description: "Public indicative tick feed; not treated as executable bid/ask liquidity.",
    requirements: ["Network access to Deriv public WebSocket"],
  },
  {
    id: "ctrader-open-api",
    name: "cTrader Open API",
    kind: "ctrader",
    status: "available",
    description: "Local Python sidecar using Spotware's official OpenApiPy SDK; read-only spot subscriptions forwarded to Kelnix.",
    requirements: ["Approved cTrader Open API application", "Accounts-only OAuth access token", "cTrader account ID", "Python 3.10+ and ctrader-open-api package"],
  },
  {
    id: "fix-session",
    name: "FIX Protocol",
    kind: "fix",
    status: "requires_broker_access",
    description: "Adapter for brokers that grant FIX market-data session access.",
    requirements: ["Broker-provided FIX endpoint", "CompIDs and credentials", "Market-data entitlement"],
  },
  {
    id: "rest-websocket-custom",
    name: "Custom REST / WebSocket",
    kind: "custom",
    status: "planned",
    description: "Adapter template for brokers with private or documented HTTP/WebSocket market-data interfaces.",
    requirements: ["Broker endpoint", "Permitted credentials and data access"],
  },
  {
    id: "desktop-terminal",
    name: "Desktop terminal adapter",
    kind: "desktop",
    status: "planned",
    description: "Future adapter for approved desktop platforms where no public API exists; uses supported UI/plugin interfaces, not credential scraping.",
    requirements: ["Supported terminal", "User-authorized local integration"],
  },
];

export function getConnectorManifests(): ConnectorManifest[] {
  return manifests.map((manifest) => ({
    ...manifest,
    requirements: [...manifest.requirements],
  }));
}

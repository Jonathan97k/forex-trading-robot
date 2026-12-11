export type ConnectorKind =
  | "rest"
  | "websocket"
  | "mt4"
  | "mt5"
  | "ctrader"
  | "fix"
  | "desktop"
  | "custom";

export type ConnectorStatus = "available" | "planned" | "requires_broker_access";

export type NormalizedQuote = {
  broker: string;
  adapterId: string;
  symbol: string;
  instrument: string;
  bid: number;
  ask: number;
  brokerTimeMs: number | null;
  receivedAtMs: number;
};

export type ConnectorManifest = {
  id: string;
  name: string;
  kind: ConnectorKind;
  status: ConnectorStatus;
  description: string;
  requirements: string[];
};

/**
 * Adapter contract for every broker integration.
 * Implementations translate a broker/platform-specific feed into this
 * normalized, read-only quote shape. Execution is deliberately not part
 * of this interface.
 */
export interface BrokerConnector {
  readonly manifest: ConnectorManifest;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  health(): Promise<{ connected: boolean; message?: string }>;
}

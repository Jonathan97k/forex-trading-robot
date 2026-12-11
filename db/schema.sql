CREATE TABLE IF NOT EXISTS market_ticks (
  id BIGSERIAL PRIMARY KEY, adapter_id TEXT NOT NULL, broker TEXT NOT NULL,
  symbol TEXT NOT NULL, instrument TEXT NOT NULL, bid DOUBLE PRECISION NOT NULL,
  ask DOUBLE PRECISION NOT NULL, broker_time_ms BIGINT, received_at_ms BIGINT NOT NULL,
  quote_type TEXT NOT NULL DEFAULT 'bid_ask'
);
CREATE INDEX IF NOT EXISTS market_ticks_instrument_time_idx ON market_ticks (instrument, received_at_ms DESC);
CREATE INDEX IF NOT EXISTS market_ticks_broker_time_idx ON market_ticks (broker, received_at_ms DESC);
CREATE TABLE IF NOT EXISTS latest_quotes (
  broker TEXT NOT NULL, instrument TEXT NOT NULL, adapter_id TEXT NOT NULL,
  symbol TEXT NOT NULL, bid DOUBLE PRECISION NOT NULL, ask DOUBLE PRECISION NOT NULL,
  broker_time_ms BIGINT, received_at_ms BIGINT NOT NULL,
  quote_type TEXT NOT NULL DEFAULT 'bid_ask', PRIMARY KEY (broker, instrument)
);
CREATE TABLE IF NOT EXISTS connector_health (
  adapter_id TEXT NOT NULL, broker TEXT NOT NULL, last_quote_at_ms BIGINT NOT NULL,
  quote_count BIGINT NOT NULL DEFAULT 0, latest_symbol TEXT NOT NULL, last_error TEXT,
  PRIMARY KEY (adapter_id, broker)
);
CREATE TABLE IF NOT EXISTS connector_heartbeats (
  adapter_id TEXT NOT NULL, broker TEXT NOT NULL, last_heartbeat_at_ms BIGINT NOT NULL,
  status TEXT NOT NULL, PRIMARY KEY (adapter_id, broker)
);

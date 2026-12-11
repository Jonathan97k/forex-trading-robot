/**
 * Explicit broker symbol aliases.
 *
 * Set BROKER_SYMBOL_MAPPINGS_JSON to a JSON array, for example:
 * [
 *   {"broker":"BrokerA-Demo","adapterId":"mt5-bridge","symbol":"EURUSD.a","instrument":"EUR/USD"},
 *   {"broker":"BrokerB-Demo","symbol":"GOLDmicro","instrument":"XAU/USD"}
 * ]
 *
 * Matching is exact after punctuation/case normalization. Broker-specific
 * rules take precedence over adapter-wide rules, which take precedence over
 * global rules. This maps names only; it does not assert equal contract size,
 * tick value, trading hours, liquidity, or execution terms.
 */
export type BrokerSymbolMapping = {
  broker?: string;
  adapterId?: string;
  symbol: string;
  instrument: string;
};

function normalizeToken(value: string): string {
  return value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function normalizeInstrument(value: string): string {
  const clean = value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!clean || clean.length > 30) return "";
  if (/^[A-Z]{6}$/.test(clean)) return clean.slice(0, 3) + "/" + clean.slice(3);
  return clean;
}

function readMappings(): BrokerSymbolMapping[] {
  const raw = process.env.BROKER_SYMBOL_MAPPINGS_JSON;
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item): BrokerSymbolMapping[] => {
      if (!item || typeof item !== "object") return [];
      const row = item as Record<string, unknown>;
      const symbol = String(row.symbol ?? "").trim().slice(0, 40);
      const instrument = normalizeInstrument(String(row.instrument ?? ""));
      const broker = row.broker == null ? undefined : String(row.broker).trim().slice(0, 60);
      const adapterId = row.adapterId == null ? undefined : String(row.adapterId).trim().slice(0, 60);
      if (!symbol || !normalizeToken(symbol) || !instrument ||
          (broker !== undefined && !broker) || (adapterId !== undefined && !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(adapterId))) return [];
      return [{ symbol, instrument, broker, adapterId }];
    });
  } catch {
    return [];
  }
}

/**
 * Resolve a broker/platform symbol to a canonical instrument.
 * Explicit mapping wins; the conservative fallback only canonicalizes a
 * six-letter FX code. Other symbols remain broker-local labels.
 */
export function resolveInstrumentSymbol(input: {
  symbol: string;
  broker?: string;
  adapterId?: string;
}): string {
  const symbolKey = normalizeToken(input.symbol);
  if (!symbolKey) return "";
  const brokerKey = normalizeToken(input.broker ?? "");
  const adapterKey = (input.adapterId ?? "").trim().toLowerCase();

  const candidates = readMappings()
    .filter((mapping) => normalizeToken(mapping.symbol) === symbolKey)
    .map((mapping) => ({
      mapping,
      brokerSpecific: Boolean(mapping.broker),
      adapterSpecific: Boolean(mapping.adapterId),
    }))
    .filter(({ mapping }) =>
      (!mapping.broker || normalizeToken(mapping.broker) === brokerKey) &&
      (!mapping.adapterId || mapping.adapterId.toLowerCase() === adapterKey),
    )
    .sort((a, b) =>
      (Number(b.brokerSpecific) + Number(b.adapterSpecific)) -
      (Number(a.brokerSpecific) + Number(a.adapterSpecific)),
    );

  if (candidates.length > 0) return candidates[0].mapping.instrument;

  const clean = normalizeToken(input.symbol);
  if (/^[A-Z]{6}$/.test(clean)) return clean.slice(0, 3) + "/" + clean.slice(3);
  return clean.length <= 30 ? clean : "";
}

/** Exposed for the settings/diagnostics API without leaking malformed config. */
export function getConfiguredSymbolMappingCount(): number {
  return readMappings().length;
}

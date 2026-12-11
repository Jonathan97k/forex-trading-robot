import Link from "next/link";
import { getConnectorManifests } from "@/lib/connectors/registry";

export const dynamic = "force-dynamic";

export default function ConnectorsPage() {
  const connectors = getConnectorManifests();
  const available = connectors.filter((item) => item.status === "available").length;

  return (
    <main style={{ maxWidth: 1080, margin: "0 auto", padding: "40px 24px", color: "var(--foreground, #e5e7eb)" }}>
      <nav style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 32 }}>
        <Link href="/" style={{ color: "inherit", textDecoration: "none", fontWeight: 700 }}>KELNIX MARKET INTELLIGENCE</Link>
        <div style={{ display: "flex", gap: 16 }}>
          <Link href="/connectors/health" style={{ color: "inherit" }}>Connector health →</Link>
          <Link href="/bridge" style={{ color: "inherit" }}>Live quote monitor →</Link>
        </div>
      </nav>
      <header style={{ marginBottom: 28 }}>
        <p style={{ letterSpacing: ".14em", fontSize: 12, opacity: .7 }}>CONNECTIVITY CONTROL PLANE</p>
        <h1 style={{ fontSize: 36, fontWeight: 750, margin: "8px 0" }}>Universal broker connectors</h1>
        <p style={{ maxWidth: 760, lineHeight: 1.6, opacity: .8 }}>
          Connect multiple brokers through the access method each one supports. Brokers do not need a public API when they provide a supported trading terminal such as MT4 or MT5.
        </p>
        <p style={{ marginTop: 18, fontSize: 14 }}>
          <strong>{available}</strong> active adapters <span style={{ opacity: .6 }}>·</span> {connectors.length} connector types catalogued
        </p>
      </header>
      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14 }}>
        {connectors.map((connector) => {
          const active = connector.status === "available";
          return (
            <article key={connector.id} style={{ border: "1px solid rgba(148,163,184,.28)", borderRadius: 14, padding: 18, background: "rgba(148,163,184,.05)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
                <h2 style={{ fontSize: 18, fontWeight: 700 }}>{connector.name}</h2>
                <span style={{ whiteSpace: "nowrap", fontSize: 11, padding: "5px 8px", borderRadius: 99, background: active ? "rgba(16,185,129,.14)" : "rgba(148,163,184,.14)" }}>
                  {active ? "AVAILABLE" : connector.status === "planned" ? "PLANNED" : "BROKER ACCESS"}
                </span>
              </div>
              <p style={{ lineHeight: 1.55, minHeight: 68, opacity: .8 }}>{connector.description}</p>
              <p style={{ fontSize: 12, fontWeight: 700, letterSpacing: ".08em", marginTop: 16 }}>REQUIREMENTS</p>
              <ul style={{ paddingLeft: 18, lineHeight: 1.7, fontSize: 13, opacity: .8 }}>
                {connector.requirements.map((requirement) => <li key={requirement}>{requirement}</li>)}
              </ul>
            </article>
          );
        })}
      </section>
      <aside style={{ marginTop: 28, borderLeft: "3px solid #64748b", padding: "12px 16px", background: "rgba(148,163,184,.07)", lineHeight: 1.6 }}>
        <strong>Important:</strong> Planned entries are not working integrations yet. Some brokers restrict data access or require entitlements. Kelnix will use documented APIs, authorized terminal bridges, FIX sessions or supported local interfaces—not credential scraping or bypassing platform security. All current connectors are read-only.
      </aside>
      <footer style={{ display: "flex", gap: 18, marginTop: 28, fontSize: 13 }}>
        <Link href="/">Market dashboard</Link>
        <Link href="/bridge">Quote monitor</Link>
        <Link href="/connectors/health">Connector health</Link>
        <a href="/api/connectors">Connector catalog API</a>
      </footer>
    </main>
  );
}

import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Forex Arbitrage Scanner",
  description: "Live read-only forex price comparison across Deriv and OANDA practice feeds.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

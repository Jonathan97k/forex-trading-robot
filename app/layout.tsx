import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kelnix Market Intelligence",
  description: "Multi-broker read-only market data, connector health and AI research platform.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

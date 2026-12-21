import type { Metadata, Viewport } from "next";
import { Archivo, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

// Archivo's width axis gives the wide "shop sign" headlines; Plex Mono is used for codes and prices.
const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo", display: "swap" });
const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ShelfMind AI — Know what will sell, stock it before it runs out",
  description:
    "Demand forecasts per shop and product, safety stock, reorder points, order quantities and stock transfers between branches.",
  applicationName: "ShelfMind AI",
  appleWebApp: { capable: true, title: "ShelfMind", statusBarStyle: "black-translucent" },
  icons: {
    icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#06120e",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${archivo.variable} ${plexMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col text-slate-100 font-sans selection:bg-amber-400 selection:text-slate-950">
        {children}
      </body>
    </html>
  );
}

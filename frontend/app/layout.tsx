import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ShelfMind AI — Retail Demand Forecasting & Inventory Optimization",
  description:
    "AI-Powered Retail Demand Forecasting and Inventory Optimization Platform (Foundation Preview)",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="h-full bg-slate-950 text-slate-100 antialiased">
      <body className="min-h-full flex flex-col bg-slate-950 text-slate-100 font-sans selection:bg-indigo-500 selection:text-white">
        {children}
      </body>
    </html>
  );
}

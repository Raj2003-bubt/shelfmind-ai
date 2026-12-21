import type { Metadata } from "next";
import Link from "next/link";
import { AisleBackdrop } from "../components/landing/AisleBackdrop";
import { LogoMark, Wordmark } from "../components/brand/Logo";
import { ReorderMath } from "../components/landing/ReorderMath";

export const metadata: Metadata = {
  title: "ShelfMind AI — Tomorrow's shelf, planned tonight",
};

/** One week in a shop, told over the 3D aisle. Each stage lines up with a camera move. */
const STAGES = [
  {
    id: "stage-1",
    when: "Saturday, 11:20 am",
    title: "An empty shelf is a sale that walked out.",
    body: "Stockouts rarely look dramatic. One gap on one shelf, a customer who leaves with nothing, and a sale that never shows up in your records.",
  },
  {
    id: "stage-2",
    when: "Sunday, 9:40 pm",
    title: "Months of sales become the weeks ahead.",
    body: "ShelfMind forecasts demand for every shop and product. The bright line is its best estimate; the band around it is the range sales are likely to land in. Each model is back-tested on weeks it has not seen before you rely on it.",
  },
  {
    id: "stage-3",
    when: "Monday, 8:00 am",
    title: "The order list writes itself.",
    body: "From the forecast and your supplier's lead time, ShelfMind sets a safety stock, a reorder point and an order quantity for every product, then flags the ones to order today.",
    receipt: {
      caption: "Example: rice, 5 kg bag",
      rows: [
        ["On the shelf", "18 bags"],
        ["Reorder point", "42 bags"],
        ["Safety stock", "14 bags"],
        ["Order today", "60 bags"],
      ],
      note: "Illustrative numbers, not from a real shop.",
    },
  },
  {
    id: "stage-4",
    when: "Tuesday, 2:15 pm",
    title: "Move stock before you buy more.",
    body: "When one branch is sitting on extra stock and another is running short, ShelfMind suggests a transfer between them, so your cash isn't tied up in a second order.",
    receipt: {
      caption: "Suggested transfer",
      rows: [
        ["From", "Branch 2 (12 weeks of cover)"],
        ["To", "Branch 4 (3 days of cover)"],
        ["Move", "24 units"],
      ],
      note: "Illustrative numbers, not from a real shop.",
    },
  },
] as const;

const AREAS = [
  ["Overview", "Sales, stock health and open actions across every shop on one screen."],
  ["Sales analytics", "Trends by shop, product and category, with seasonality and moving averages."],
  ["Demand forecasting", "Forecasts per shop and product with likely ranges and back-test scores."],
  ["Inventory health", "Safety stock, reorder points and order quantities, with stockout and overstock alerts."],
  ["Stock transfers", "Suggested moves between branches before you place a new order."],
  ["Data import", "Upload sales and stock files; every import is checked and logged."],
] as const;

export default function HomePage() {
  return (
    <div className="relative isolate">
      <AisleBackdrop />

      <header className="fixed inset-x-0 top-0 z-30 bg-gradient-to-b from-night via-night/80 to-transparent">
        <div
          aria-hidden="true"
          className="h-px origin-left bg-lamp/80"
          style={{ transform: "scaleX(var(--story, 0))" }}
        />
        <nav className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8" aria-label="Main">
          <Link href="/" className="flex items-center gap-3 rounded-lg" aria-label="ShelfMind home">
            <LogoMark className="h-9 w-9" />
            <Wordmark />
          </Link>
          <Link
            href="/dashboard"
            className="rounded-full border border-slate-100/15 bg-night/60 px-4 py-2 text-sm font-medium text-slate-100 backdrop-blur hover:border-lamp/60 hover:text-lamp-soft"
          >
            Open the dashboard
          </Link>
        </nav>
      </header>

      <main id="story">
        {/* Stage 0: the hero, over the wide aisle. */}
        <section className="flex min-h-svh items-end px-5 pb-[14vh] pt-28 sm:px-8 md:items-center md:pb-0">
          <div className="mx-auto w-full max-w-7xl">
            <h1 className="font-display max-w-[13ch] text-[clamp(2.75rem,7.4vw,6.6rem)] text-slate-50">
              Tomorrow&apos;s shelf, planned tonight.
            </h1>
            <p className="mt-7 max-w-[46ch] text-lg leading-relaxed text-slate-300 sm:text-xl">
              ShelfMind reads your sales history, forecasts demand for every shop and product, and tells you what to
              order, how much, and when.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link
                href="/dashboard"
                className="lamp-glow rounded-full bg-lamp px-6 py-3 text-base font-semibold text-night hover:bg-lamp-soft"
              >
                Open the dashboard
              </Link>
              <a
                href="#stage-1"
                className="rounded-full px-5 py-3 text-base font-medium text-slate-300 hover:text-slate-50"
              >
                Follow one week in a shop
              </a>
            </div>
          </div>
        </section>

        {STAGES.map((stage) => (
          <section key={stage.id} id={stage.id} className="flex min-h-svh items-end px-5 pb-[12vh] sm:px-8 md:items-center md:pb-0">
            <div className="mx-auto w-full max-w-7xl">
              <div className="max-w-xl">
                <p className="font-mono text-sm text-lamp-soft">{stage.when}</p>
                <h2 className="font-display mt-4 text-[clamp(2rem,4.6vw,3.9rem)] text-slate-50">{stage.title}</h2>
                <p className="mt-6 max-w-[52ch] text-base leading-relaxed text-slate-300 sm:text-lg">{stage.body}</p>
                {"receipt" in stage && (
                  <figure className="glass mt-8 max-w-md rounded-2xl px-6 py-5">
                    <figcaption className="text-sm font-semibold text-slate-100">{stage.receipt.caption}</figcaption>
                    <dl className="mt-3">
                      {stage.receipt.rows.map(([label, value], i) => (
                        <div
                          key={label}
                          className={`receipt-row ${i === stage.receipt.rows.length - 1 ? "text-mint" : "text-slate-300"}`}
                        >
                          <dt>{label}</dt>
                          <dd className="text-right">{value}</dd>
                        </div>
                      ))}
                    </dl>
                    <p className="mt-3 text-xs text-slate-500">{stage.receipt.note}</p>
                  </figure>
                )}
              </div>
            </div>
          </section>
        ))}

        {/* Stage 5: pull back to the whole shop. */}
        <section id="stage-5" className="flex min-h-svh items-end px-5 pb-[12vh] sm:px-8 md:items-center md:pb-0">
          <div className="mx-auto w-full max-w-7xl">
            <div className="max-w-2xl">
              <p className="font-mono text-sm text-lamp-soft">Every evening</p>
              <h2 className="font-display mt-4 text-[clamp(2.3rem,5.6vw,4.8rem)] text-slate-50">
                Close up knowing tomorrow is covered.
              </h2>
              <div className="mt-9 flex flex-wrap items-center gap-4">
                <Link
                  href="/dashboard"
                  className="lamp-glow rounded-full bg-lamp px-6 py-3 text-base font-semibold text-night hover:bg-lamp-soft"
                >
                  Open the dashboard
                </Link>
                <p className="max-w-[34ch] text-sm text-slate-400">
                  The public dashboard runs on synthetic demo data from example shops.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <ReorderMath />

      <section aria-labelledby="inside" className="relative bg-night px-5 py-24 sm:px-8">
        <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-[1fr_2fr]">
          <h2 id="inside" className="font-display text-[clamp(1.9rem,3.6vw,3rem)] text-slate-50">
            What&apos;s in the dashboard
          </h2>
          <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {AREAS.map(([name, text]) => (
              <div key={name} className="border-t border-slate-100/10 pt-5">
                <dt className="text-lg font-semibold text-slate-100">{name}</dt>
                <dd className="mt-2 leading-relaxed text-slate-400">{text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <footer className="border-t border-slate-100/10 bg-night px-5 py-8 text-sm text-slate-500 sm:px-8">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <span className="flex items-center gap-3">
            <LogoMark className="h-6 w-6" />
            ShelfMind AI: demand forecasting and stock planning for shops
          </span>
          <Link href="/dashboard" className="text-slate-300 hover:text-lamp-soft">
            Open the dashboard
          </Link>
        </div>
      </footer>
    </div>
  );
}

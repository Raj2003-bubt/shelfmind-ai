import type { MetadataRoute } from "next";

/** Web app manifest: lets phones and desktops install ShelfMind like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ShelfMind AI — Demand Forecasting & Inventory",
    short_name: "ShelfMind",
    description: "Retail demand forecasting, inventory health and stock transfers in one dashboard.",
    id: "/",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#06120e",
    theme_color: "#06120e",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

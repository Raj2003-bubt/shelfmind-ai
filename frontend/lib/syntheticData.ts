/**
 * syntheticData.ts — Deterministic synthetic chart data for ShelfMind AI
 *
 * All values here are static design fixtures — NOT derived from real
 * transactions, sensor readings, or trained models.
 *
 * Rules:
 *   - No Math.random(). All data is deterministic so that SSR and
 *     client hydration always produce identical output.
 *   - Each time window must produce visually distinct series so the
 *     controls are honest (changing the window genuinely changes the chart).
 */

export type TimeRange = "7d" | "30d" | "90d";

export interface SalesChartData {
  /** SVG polyline points string for the primary demand line */
  primaryPoints: string;
  /** SVG polygon points string for the shaded area under primary line */
  areaPoints: string;
  /** SVG polyline points string for the EMA smoothing line */
  emaPoints: string;
  /** X-axis time labels (left → right) */
  labels: string[];
  /** Human-readable description of the EMA window */
  emaLabel: string;
}

/**
 * Returns deterministic SVG chart data for a given sales time window.
 * SVG viewBox is 700×160; Y=0 is top (high demand), Y=160 is bottom (zero).
 */
export function getSalesChartData(range: TimeRange): SalesChartData {
  switch (range) {
    case "7d":
      return {
        // 7 data points (Day 1 → Day 7) — shorter, tighter amplitude
        primaryPoints:
          "0,120 116,105 233,115 350,90 466,100 583,80 700,70",
        areaPoints:
          "0,160 0,120 116,105 233,115 350,90 466,100 583,80 700,70 700,160",
        emaPoints:
          "0,130 116,118 233,114 350,105 466,100 583,92 700,82",
        labels: ["Day 1", "Day 2", "Day 3", "Day 4", "Day 5", "Day 6", "Today (T-0)"],
        emaLabel: "3-Day EMA",
      };

    case "30d":
      return {
        // 11 data points spanning ~30 days — moderate variance, visible trend
        primaryPoints:
          "0,110 70,95 140,120 210,80 280,65 350,90 420,50 490,70 560,40 630,55 700,25",
        areaPoints:
          "0,160 0,110 70,95 140,120 210,80 280,65 350,90 420,50 490,70 560,40 630,55 700,25 700,160",
        emaPoints:
          "0,125 70,110 140,105 210,95 280,85 350,80 420,70 490,62 560,52 630,48 700,38",
        labels: ["Day 1", "Day 5", "Day 10", "Day 15", "Day 20", "Today (T-0)"],
        emaLabel: "7-Day EMA",
      };

    case "90d":
      return {
        // 13 data points spanning ~90 days — wider seasonal swing
        primaryPoints:
          "0,130 54,115 108,100 162,120 216,90 270,55 324,75 378,45 432,65 486,30 540,50 621,35 700,15",
        areaPoints:
          "0,160 0,130 54,115 108,100 162,120 216,90 270,55 324,75 378,45 432,65 486,30 540,50 621,35 700,15 700,160",
        emaPoints:
          "0,138 54,128 108,118 162,112 216,100 270,85 324,78 378,65 432,58 486,46 540,42 621,36 700,28",
        labels: ["Month 1", "Month 2", "Month 3", "Today (T-0)"],
        emaLabel: "21-Day EMA",
      };
  }
}

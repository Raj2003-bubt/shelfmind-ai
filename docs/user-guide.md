# User guide

ShelfMind turns daily sales and stock counts into forecasts, order quantities and transfer
suggestions. Each tab is a step; the open tab is in the address (`#inventory`), so links can be shared.

| Tab | What to do there |
|---|---|
| **Overview** | Headline numbers: forecast units per day, forecast accuracy (1 − WAPE), items needing action, recommended order value; the stockout watchlist; the five-step flow (click a step to open it). |
| **Sales Analytics** | Trends, ABC (revenue share), velocity, XYZ (variability), seasonality and promotions, by store and category. |
| **Demand Forecasting** | *Run forecast* (horizon 7–90 days). Seven models are backtested per store × SKU and the best is chosen per series; see the leaderboard, totals chart and any series with its 80 % interval. |
| **Inventory Health** | *Build plan* from a forecast run (7- or 14-day review). Each item shows safety stock, reorder point, order-up-to level, order quantity, days of cover and the calculation in full. |
| **Stock Transfers** | Moves surplus from stores above their order-up-to level to stores that are out of stock or below their reorder point, before buying from suppliers. |
| **Data Import** | Upload CSV/XLSX for stores, suppliers, products, sales and inventory (in that order). Invalid rows are rejected with the reason; valid rows are saved. |

**Signing in.** Viewing is open. Importing, running forecasts and building plans need an analyst or
admin account when sign-in is enabled: use *Sign in* in the header.

**Data labels.** Every live view says whether it was computed from **synthetic** (generated) data,
**real** imported data, or a mix. Synthetic results show how the method works; they are not business
results.

**Typical cycle.** Import the latest sales and stock counts → run a forecast → build a plan → review
transfers → place supplier orders for what remains.

# DuoChartts Chart Terminal

A self-hostable forex, metals and crypto charting terminal built on **TradingView Advanced Charts** and **Meridian FX** market data.

The terminal is a full TradingView charting experience - drawings, indicators, compare, symbol search, templates, saved layouts, watchlist, price alerts, economic calendar and custom indicator scripts - with tabbed charts and bar replay, wrapped in a light, responsive interface.

![DuoChartts chart terminal](docs/terminal.png)

A product demo is included at [public/demo.mp4](public/demo.mp4).

---

## Features

**Charting (TradingView Advanced Charts)**
- Candlesticks, bars, hollow candles, Heikin Ashi, line, area, baseline and more
- Drawings and objects: trend lines, Fibonacci, patterns, annotations, measuring, magnets, object tree, undo/redo
- 100+ built-in indicators, indicator templates and settings
- Compare symbols, symbol search, chart templates and saved layouts
- Custom intervals, including any `M{n}` / `H{n}` / `D{n}` timeframe Meridian supports
- Time zone selection, screenshots, fullscreen, volume, market status
- Symbol logos (flags for FX, coin icons for crypto) in the tabs, watchlist and symbol search

**Workspace**
- Chrome-style chart tabs - add, close and switch independent charts, each with its own symbol, interval, drawings, indicators and replay state
- Bar replay per chart: **Bar replay** in the chart toolbar, then click any bar to start from there (`Space` pause/play, `←`/`→` step, `Home` first bar, `End` exit)
- Right tool rail with watchlist, price alerts, economic calendar and scripts

**Market panels**
- Watchlist with live quotes (WebSocket ticks when available, REST polling otherwise), column view (symbol / last / change / change %), per-row removal and a searchable add-symbol picker with category pills
- Pair details for the active chart: type, bid/ask, spread, last, change, day range, 52-week range, volume vs 30-day average
- Price alerts (Meridian): create above/below alerts at a target price, list and cancel them
- Economic calendar (Meridian): weekly macro events with impact and currency filters, forecast/previous/actual
- Custom indicator scripts: write JavaScript studies in the Scripts panel; they are registered into the chart's Indicators dialog

**Data**
- Live candles and ticks from the Meridian WebSocket, with REST history sync
- Public preview works without a key (limited symbols, 240 candles); an API key unlocks the full instrument catalogue, crypto, streaming, alerts, the calendar and custom timeframes

---

## Get Meridian market data

The terminal needs market data. Meridian provides it at [meridianfxdata.site](https://meridianfxdata.site).

- **One-time fee: $50** - get Meridian market data for the terminal, then create an API key in the Meridian dashboard.
- Without a key the terminal runs on Meridian's public preview: a handful of FX/metals symbols, up to 240 candles per request, no streaming.
- With a key you get the full instrument catalogue, crypto pairs, the live WebSocket stream, the full available candle history (paged and reassembled by the app), price alerts, the economic calendar and custom timeframes.

Paste the key into `MERIDIAN_API_KEY` in your environment file (below). The key is only read server-side and never reaches the browser.

---

## Requirements

- Node.js 20 or newer
- A **Meridian API key** ([meridianfxdata.site](https://meridianfxdata.site)) for live data
- **TradingView Advanced Charts** library access - licensed software that is not provided by this repository (see [Charting library](#charting-library))

---

## Run locally

```bash
git clone <your-repo-url>
cd DuoCharts
npm install
```

Create `.env` from `.env.example`:

```ini
MERIDIAN_BASE_URL=https://api.meridianfxdata.site
MERIDIAN_API_KEY=your-meridian-api-key
PORT=8787
```

Then:

```bash
npm run dev
```

- Express API: `http://localhost:8787`
- Vite UI: `http://localhost:5173` (proxies `/api` to `http://127.0.0.1:8787`)

If `MERIDIAN_API_KEY` is empty the app still starts and uses the public preview.

### Charting library

The TradingView Advanced Charts files are served from `public/charting_library/`. If that folder is empty:

1. Obtain the Advanced Charts archive from your TradingView account (access is licensed per developer).
2. Copy the archive's `charting_library` folder contents into `public/charting_library/` so that `public/charting_library/charting_library.standalone.js` exists.
3. Reload the app.

Without the library the terminal shows a chart-unavailable notice; the landing page preview still renders with Lightweight Charts.

---

## Deploy to Cloudflare Pages

1. Push the repository to GitHub.
2. In Cloudflare: **Workers & Pages → Create → Pages → Connect to Git** and select the repo.
3. Build command: `npm run build`
4. Build output directory: `dist`
5. Add environment variables for **Production and Preview**:
   - `MERIDIAN_BASE_URL` = `https://api.meridianfxdata.site`
   - `MERIDIAN_API_KEY` = your Meridian key (store it as a **Secret**)
6. Deploy. Pages builds the Vite app and deploys `functions/api/[[path]].ts` automatically.
7. Attach your custom domains in **Pages → Custom domains**.

Direct deployment is also possible after `wrangler login`:

```bash
npm run deploy:pages
```

Note: `dist` and `node_modules` are ignored by git; the charting library folder is served from `public/` and must be present at build time.

### Exact Pages stack locally

```bash
copy .dev.vars.example .dev.vars
npm run dev:pages
```

- Pages UI and Functions: `http://127.0.0.1:8788`

`.dev.vars` is ignored by git.

---

## Project structure

```text
functions/                Cloudflare Pages Functions
  api/[[path]].ts         /api proxy to Meridian
  _lib/meridian.ts        Upstream helpers, instruments, candles
public/
  charting_library/       TradingView Advanced Charts (licensed)
  flags/                  Currency flags used by pair icons
  coins/                  Crypto coin icons
  licenses/               Third-party license texts
server/index.mjs          Local Express fallback API + static server
src/
  components/
    MarketChart.tsx      One chart: data, stream, replay, panels
    AdvancedChart.tsx    TradingView widget wrapper + datafeed hooks
    WatchlistPanel.tsx   Watchlist, symbol picker
    PairDetails.tsx      Active pair details block
    AlertsPanel.tsx      Meridian price alerts
    CalendarPanel.tsx    Meridian economic calendar
    ScriptsPanel.tsx     Custom indicator script editor
  tradingview/
    datafeed.ts          Datafeed API implementation
    library.ts           Advanced Charts loader
    types.ts             Local typings for the library API
  lib/                   API client, formatting, stream, icons, storage
  pages/                 Landing page and terminal
```

---

## API routes

Served by the Express fallback and the Pages Function:

- `GET /api/health` - server mode and upstream configuration
- `GET /api/symbols` - instrument catalogue (Meridian `/instruments` when a key is set) and timeframes
- `GET /api/quotes?symbols=EURUSD,XAUUSD` - quotes with last price and day change
- `GET /api/candles?symbol=EURUSD&timeframe=H1&price_type=bid&limit=240` - normalized OHLC candles
- `GET /api/alerts?status=active`, `POST /api/alerts`, `DELETE /api/alerts/{id}` - Meridian price alerts
- `GET /api/calendar?start=...&end=...&impact=high&currency=USD` - Meridian economic calendar
- `GET /api/ws-token` - WebSocket token for the market stream

---

## Customization

- **Theme** - colors live in `:root` in `src/styles.css`; chart colors in `src/tradingview/AdvancedChart.tsx` (`WIDGET_OVERRIDES`).
- **Instruments** - served from Meridian when a key is configured; the curated fallback list is `src/lib/markets.ts`.
- **Pair icons** - `src/lib/symbolIcons.ts` maps currencies/coins to files in `public/flags` and `public/coins`. Add one map entry and drop in the SVG to support a new pair.
- **Timeframes** - `src/tradingview/datafeed.ts` converts between Meridian timeframes (`M{n}`, `H{n}`, `D{n}`, `W1`) and TradingView resolutions.

---

## Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| "Chart unavailable" | `public/charting_library` is missing - install the licensed library |
| 401 / unauthorized | Missing or invalid `MERIDIAN_API_KEY` |
| Custom timeframe rejected | Meridian custom timeframes need a Professional or Business plan |
| Alerts or calendar 503 | No API key configured, or the plan does not include the feature |
| Symbols list is short | No API key - only the public preview instruments are available |
| Streaming never connects | `/api/ws-token` requires an authenticated Meridian plan |

---

## Licensing and attribution

- TradingView Lightweight Charts™ is licensed under Apache-2.0. See `NOTICE` and `public/licenses/lightweight-charts.txt`.
- TradingView Advanced Charts is TradingView's licensed software. Use and redistribution must comply with TradingView's Advanced Charts license; each deployment must hold its own agreement with TradingView.
- Flag icons from [flagcdn.com](https://flagcdn.com), coin icons from [cryptocurrency-icons](https://github.com/spothq/cryptocurrency-icons) (MIT).
- DuoChartts is not affiliated with TradingView. Market data is provided by [Meridian FX](https://meridianfxdata.site) and is subject to Meridian's terms.

Charts are for research and education only. They are not investment advice, and historical prices do not guarantee future results.

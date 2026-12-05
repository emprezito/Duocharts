# NoizLabs

A free, public forex replay terminal. One clean trading chart, one replay control, and a landing page. No dashboards, no account, no paywall.

The interface is a light theme built around TradingView Lightweight Charts and live Meridian FX market data.

## Pages

- `#/` — landing page with the product story, market list and replay preview.
- `#/replay` — the replay terminal.
- `#/replay?symbol=XAUUSD` — deep link straight into a market.

## Features

- Candlestick chart with volume, crosshair OHLC values and a symbol watermark.
- Bar-by-bar replay: step forward and back, scrub the history, or play at 1×, 2×, 4× or 8× speed.
- 19 public markets: 12 FX/metals pairs and 7 crypto pairs — BTCUSD, ETHUSD, SOLUSD, BNBUSD, XRPUSD, LTCUSD and BCHUSD.
- Timeframes from M1 through W1, as provided by Meridian.
- Keyboard controls: `Space` play/pause, `←` / `→` step, `Home` / `End` jump.
- Responsive light interface for desktop and mobile.
- Public preview mode needs no API key: up to 240 candles per request. A server-side Meridian API key unlocks deeper history up to 5,000 candles per request.

## Production architecture

```text
Browser
  -> Cloudflare Pages (React UI)
  -> Cloudflare Pages Function /api/*
  -> https://api.meridianfxdata.site
  -> Caddy on the Windows VPS
  -> FastAPI + TimescaleDB + MT5 collector
```

- NoizLabs is hosted on Cloudflare Pages.
- Meridian remains on the Windows VPS because it depends on the MT5 terminal, Python collector and TimescaleDB.
- The Pages Function in `functions/api/[[path]].ts` proxies `/api/*` to Meridian. The API key never reaches the browser.
- `server/index.mjs` remains available as a local/self-hosted fallback, but Cloudflare Pages is the production target.

## Stack

- React 18 + TypeScript + Vite
- TradingView Lightweight Charts 5.x
- Cloudflare Pages + Pages Functions
- Wrangler for local Pages development and optional direct deploys
- Meridian FX market data API
- Lucide icons

## Run locally

```bash
npm install
npm run dev
```

- Express API: `http://localhost:8787`
- Vite UI: `http://localhost:5173` (proxies `/api` to `http://127.0.0.1:8787`)

To run the exact Cloudflare Pages stack locally:

```bash
copy .dev.vars.example .dev.vars
npm run dev:pages
```

- Pages UI and Functions: `http://127.0.0.1:8788`

## Cloudflare Pages deployment

1. The GitHub repository is `emprezito/Noizlab-Backtesting`.
2. In Cloudflare, go to **Workers & Pages → Create → Pages → Connect to Git**.
3. Select that repository and use:
   - Build command: `npm run build`
   - Build output directory: `dist`
4. Add these environment variables for both Production and Preview:
   - `MERIDIAN_BASE_URL` = `https://api.meridianfxdata.site`
   - `MERIDIAN_API_KEY` = your Meridian key, stored as a **Secret**
5. Deploy. Pages will build the Vite app and deploy `functions/api/[[path]].ts` automatically.
6. Attach `noizlabs.fun` and `www.noizlabs.fun` in **Pages → Custom domains**.
7. If the Pages project name is not `noizlabs`, update `name` in `wrangler.toml`.

When migrating from Vercel, remove the old Vercel A/CNAME records after Cloudflare Pages has been attached, otherwise the domain can keep resolving to a stale Vercel deployment.

The GitHub integration is the recommended deployment path. Direct deployment is also available after `wrangler login`:

```bash
npm run deploy:pages
```

## Configuration

### Cloudflare Pages

Copy `.dev.vars.example` to `.dev.vars` for local Pages development:

```ini
MERIDIAN_BASE_URL=https://api.meridianfxdata.site
MERIDIAN_API_KEY=
```

`.dev.vars` is ignored by Git. In Cloudflare, keep `MERIDIAN_API_KEY` as a Secret and never expose it through a `VITE_*` variable.

### Local Express fallback

Copy `.env.example` to `.env`:

```ini
MERIDIAN_BASE_URL=https://api.meridianfxdata.site
MERIDIAN_API_KEY=
PORT=8787
```

`npm start` serves `dist/` and the `/api` proxy on `PORT` (default `8787`).

## API routes

- `GET /api/health` — server mode and upstream configuration
- `GET /api/symbols` — instrument metadata and allowed timeframes
- `GET /api/quotes?symbols=EURUSD,XAUUSD` — live quotes
- `GET /api/candles?symbol=EURUSD&timeframe=H1&price_type=bid&limit=240` — normalized historical candles

## Replay controls

- The play button starts a replay. If the playhead is already at the latest candle, playback restarts from the beginning of the loaded series.
- The slider jumps to any candle in the loaded history.
- `Latest` jumps to the most recent candle and pauses playback.
- The speed selector changes the playback interval.
- The chart always shows a 140-candle window ending at the current playhead.

## Data and limits

The public Meridian preview allows 12 FX/metals symbols, up to 240 candles per request, and 240 requests per minute. Crypto pairs are available through Meridian's authenticated endpoint. The terminal requests deeper history by default and lets the API layer clamp the response to the current plan. With `MERIDIAN_API_KEY` configured, the Pages Function uses Meridian's authenticated candle endpoint and can return up to 5,000 candles.

Market data is provided by [Meridian FX](https://meridianfxdata.site) and remains subject to Meridian's terms and your redistribution rights.

## Licensing and attribution

- TradingView Lightweight Charts™ is licensed under Apache-2.0. See `NOTICE` and `public/licenses/lightweight-charts.txt`.
- The chart displays TradingView attribution and the footer links to Lightweight Charts.
- TradingView Advanced Charts is not bundled. Any future use requires a separate TradingView license and review.
- NoizLabs is not affiliated with TradingView. Market data is provided by Meridian FX.

Replay is for research and education only. It is not investment advice, and historical prices do not guarantee future results.

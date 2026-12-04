import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = express();

const PORT = Number(process.env.PORT || 8787);
const UPSTREAM = (process.env.MERIDIAN_BASE_URL || 'https://api.meridianfxdata.site').replace(/\/+$/, '');
const API_KEY = (process.env.MERIDIAN_API_KEY || '').trim();

const TIMEFRAMES = {
  M1: 60,
  M5: 300,
  M15: 900,
  M30: 1800,
  H1: 3600,
  H4: 14400,
  D1: 86400,
  W1: 604800,
};

const INSTRUMENTS = [
  { symbol: 'EURUSD', description: 'Euro / US Dollar', pipSize: 0.0001, contractSize: 100000, digits: 5 },
  { symbol: 'GBPUSD', description: 'British Pound / US Dollar', pipSize: 0.0001, contractSize: 100000, digits: 5 },
  { symbol: 'USDJPY', description: 'US Dollar / Japanese Yen', pipSize: 0.01, contractSize: 100000, digits: 3 },
  { symbol: 'XAUUSD', description: 'Gold / US Dollar', pipSize: 0.1, contractSize: 100, digits: 2 },
  { symbol: 'USDCHF', description: 'US Dollar / Swiss Franc', pipSize: 0.0001, contractSize: 100000, digits: 5 },
  { symbol: 'AUDUSD', description: 'Australian Dollar / US Dollar', pipSize: 0.0001, contractSize: 100000, digits: 5 },
  { symbol: 'EURJPY', description: 'Euro / Japanese Yen', pipSize: 0.01, contractSize: 100000, digits: 3 },
  { symbol: 'GBPJPY', description: 'British Pound / Japanese Yen', pipSize: 0.01, contractSize: 100000, digits: 3 },
  { symbol: 'AUDJPY', description: 'Australian Dollar / Japanese Yen', pipSize: 0.01, contractSize: 100000, digits: 3 },
  { symbol: 'EURGBP', description: 'Euro / British Pound', pipSize: 0.0001, contractSize: 100000, digits: 5 },
  { symbol: 'EURNZD', description: 'Euro / New Zealand Dollar', pipSize: 0.0001, contractSize: 100000, digits: 5 },
  { symbol: 'XAGUSD', description: 'Silver / US Dollar', pipSize: 0.01, contractSize: 5000, digits: 3 },
];

const PUBLIC_SYMBOLS = new Set(INSTRUMENTS.map((entry) => entry.symbol));
const MAX_LIMIT_PUBLIC = 240;
const MAX_LIMIT_PRIVATE = 5000;
const DEFAULT_LIMIT = 240;

const cache = new Map();
const pending = new Map();

function cacheGet(key) {
  const entry = cache.get(key);
  if (!entry) return undefined;
  if (entry.expires <= Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return entry.value;
}

function cacheSet(key, value, ttlMs) {
  cache.set(key, { value, expires: Date.now() + ttlMs });
}

function cached(key, ttlMs, load) {
  const hit = cacheGet(key);
  if (hit !== undefined) return Promise.resolve(hit);
  if (pending.has(key)) return pending.get(key);
  const task = load()
    .then((value) => {
      cacheSet(key, value, ttlMs);
      return value;
    })
    .finally(() => pending.delete(key));
  pending.set(key, task);
  return task;
}

async function upstreamJson(pathname, options = {}) {
  const headers = { accept: 'application/json', ...(options.headers || {}) };
  if (API_KEY) headers['X-API-Key'] = API_KEY;
  const response = await fetch(`${UPSTREAM}${pathname}`, {
    headers,
    signal: AbortSignal.timeout(options.timeoutMs || 20000),
  });
  const text = await response.text();
  let body = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  if (!response.ok) {
    const detail = body && typeof body === 'object' ? body.detail : null;
    const message =
      (detail && typeof detail === 'object' && (detail.message || detail.code)) ||
      (typeof detail === 'string' ? detail : null) ||
      `Market data request failed (${response.status})`;
    const error = new Error(message);
    error.status = response.status;
    error.detail = detail;
    throw error;
  }
  return body;
}

function publicCandles(symbol, timeframe, priceType, limit) {
  const query = new URLSearchParams({
    symbol,
    timeframe,
    price_type: priceType,
    limit: String(Math.min(limit, MAX_LIMIT_PUBLIC)),
  });
  return upstreamJson(`/api/v1/public/candles?${query.toString()}`);
}

function authenticatedCandles(symbol, timeframe, priceType, limit) {
  const seconds = TIMEFRAMES[timeframe];
  const end = new Date();
  const start = new Date(end.getTime() - seconds * 1000 * (limit + 5));
  const query = new URLSearchParams({
    symbol,
    timeframe,
    price_type: priceType,
    start: start.toISOString(),
    end: end.toISOString(),
    limit: String(limit),
  });
  return upstreamJson(`/api/v1/candles?${query.toString()}`);
}

function normalizeCandles(rows) {
  const byTime = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const ms = Date.parse(row.time);
    if (!Number.isFinite(ms)) continue;
    const time = Math.floor(ms / 1000);
    byTime.set(time, {
      time,
      open: Number(row.open),
      high: Number(row.high),
      low: Number(row.low),
      close: Number(row.close),
      volume: Number(row.tick_count || 0),
    });
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

function normalizeSymbol(value) {
  return String(value || '').trim().toUpperCase().replace(/[^A-Z0-9._-]/g, '').slice(0, 24);
}

function normalizeTimeframe(value) {
  return String(value || 'H1').trim().toUpperCase();
}

function parseQuoteSymbols(value) {
  return String(value || '')
    .split(',')
    .map(normalizeSymbol)
    .filter(Boolean);
}

app.disable('x-powered-by');

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    mode: API_KEY ? 'authenticated' : 'public-preview',
    upstream: UPSTREAM,
    instruments: INSTRUMENTS.length,
    time: new Date().toISOString(),
  });
});

app.get('/api/symbols', (req, res) => {
  res.json({ instruments: INSTRUMENTS, timeframes: Object.keys(TIMEFRAMES) });
});

app.get('/api/quotes', async (req, res, next) => {
  try {
    const requested = parseQuoteSymbols(req.query.symbols);
    const payload = await cached('quotes', 1000, () => upstreamJson('/api/v1/public/quotes'));
    const rows = Array.isArray(payload) ? payload : [];
    const filtered = requested.length
      ? rows.filter((quote) => requested.includes(normalizeSymbol(quote.symbol)))
      : rows;
    res.json({ quotes: filtered, fetchedAt: new Date().toISOString() });
  } catch (error) {
    next(error);
  }
});

app.get('/api/candles', async (req, res, next) => {
  try {
    const symbol = normalizeSymbol(req.query.symbol);
    const timeframe = normalizeTimeframe(req.query.timeframe);
    const priceType = String(req.query.price_type || 'bid').toLowerCase();
    const requestedLimit = Number(req.query.limit || DEFAULT_LIMIT);

    if (!symbol) {
      return res.status(400).json({ error: 'A symbol is required' });
    }
    if (!TIMEFRAMES[timeframe]) {
      return res.status(400).json({ error: `Unsupported timeframe ${timeframe}` });
    }
    if (priceType !== 'bid' && priceType !== 'ask') {
      return res.status(400).json({ error: 'price_type must be bid or ask' });
    }

    const maximum = API_KEY ? MAX_LIMIT_PRIVATE : MAX_LIMIT_PUBLIC;
    const limit = Math.max(1, Math.min(Number.isFinite(requestedLimit) ? Math.floor(requestedLimit) : DEFAULT_LIMIT, maximum));
    const cacheKey = `candles:${symbol}:${timeframe}:${priceType}:${limit}:${API_KEY ? 'key' : 'public'}`;

    const payload = await cached(cacheKey, 5000, async () => {
      let source = 'meridian';
      let data;
      if (API_KEY) {
        try {
          data = await authenticatedCandles(symbol, timeframe, priceType, limit);
        } catch (error) {
          if (!PUBLIC_SYMBOLS.has(symbol)) throw error;
          source = 'public-fallback';
          data = await publicCandles(symbol, timeframe, priceType, Math.min(limit, MAX_LIMIT_PUBLIC));
        }
      } else {
        if (!PUBLIC_SYMBOLS.has(symbol)) {
          const error = new Error(`${symbol} requires an authenticated Meridian plan`);
          error.status = 400;
          throw error;
        }
        source = 'public';
        data = await publicCandles(symbol, timeframe, priceType, limit);
      }
      return {
        symbol,
        timeframe,
        priceType,
        source,
        candles: normalizeCandles(data && data.candles),
        fetchedAt: new Date().toISOString(),
      };
    });

    res.set('Cache-Control', 'no-store');
    res.json(payload);
  } catch (error) {
    next(error);
  }
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use(express.static(path.join(root, 'dist'), { maxAge: '1h', index: false }));

app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  return res.sendFile(path.join(root, 'dist', 'index.html'), (error) => {
    if (error) next();
  });
});

app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = Number(error.status) || 502;
  const message =
    status === 429
      ? 'The market data rate limit was reached. Try again in a moment.'
      : error.message || 'Market data request failed';
  if (status >= 500) console.error(`[api] ${req.method} ${req.originalUrl}: ${error.message}`);
  res.status(status).json({ error: message });
});

const purge = setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of cache) {
    if (entry.expires <= now) cache.delete(key);
  }
}, 60000);
purge.unref();

app.listen(PORT, '0.0.0.0', () => {
  console.log(`NoizLab server listening on http://localhost:${PORT}`);
  console.log(`Market data: ${UPSTREAM} (${API_KEY ? 'authenticated' : 'public preview'})`);
});

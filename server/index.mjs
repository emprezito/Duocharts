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

const STANDARD_TIMEFRAMES = new Set(Object.keys(TIMEFRAMES));

/**
 * Length of a Meridian timeframe in seconds, or null when unsupported.
 * Meridian accepts M{n}, H{n} and D{n} between 1 minute and 366 days, plus W1.
 */
function timeframeSeconds(timeframe) {
  const match = /^([MHDW])(\d+)$/.exec(timeframe);
  if (!match) return null;
  const count = Number(match[2]);
  if (!Number.isInteger(count) || count < 1) return null;
  if (match[1] === 'W' && count !== 1) return null;
  const unitSeconds =
    match[1] === 'M' ? 60 : match[1] === 'H' ? 3600 : match[1] === 'D' ? 86400 : 604800;
  const seconds = count * unitSeconds;
  return seconds >= 60 && seconds <= 366 * 86400 ? seconds : null;
}

const PUBLIC_SYMBOLS = new Set(INSTRUMENTS.map((entry) => entry.symbol));
const MAX_LIMIT_PUBLIC = 240;
const MAX_LIMIT_PRIVATE = 5000;
const FULL_HISTORY_MAX = Math.max(
  MAX_LIMIT_PRIVATE,
  Number(process.env.HISTORY_MAX_BARS) || 100000,
);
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
    method: options.method || 'GET',
    headers,
    body: options.body,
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
  const seconds = timeframeSeconds(timeframe) ?? 3600;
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

async function authenticatedCandlesPaged(symbol, timeframe, priceType, limit) {
  const seconds = timeframeSeconds(timeframe) ?? 3600;
  const finite = Number.isFinite(limit);
  const pageSize = finite ? Math.min(limit, MAX_LIMIT_PRIVATE) : MAX_LIMIT_PRIVATE;
  const maxPages = finite
    ? Math.ceil(limit / pageSize) + 2
    : Number(process.env.HISTORY_MAX_PAGES || 2000);
  const collected = new Map();
  let end = new Date();

  for (let page = 0; page < maxPages && (!finite || collected.size < limit); page += 1) {
    const start = new Date(end.getTime() - seconds * 1000 * (pageSize + 5));
    const query = new URLSearchParams({
      symbol,
      timeframe,
      price_type: priceType,
      start: start.toISOString(),
      end: end.toISOString(),
      limit: String(pageSize),
    });
    const payload = await upstreamJson(`/api/v1/candles?${query.toString()}`);
    const rows = payload && Array.isArray(payload.candles) ? payload.candles : [];
    if (!rows.length) break;

    let added = 0;
    let oldestMs = Infinity;
    for (const row of rows) {
      const ms = Date.parse(row.time);
      if (!Number.isFinite(ms)) continue;
      oldestMs = Math.min(oldestMs, ms);
      if (!collected.has(ms)) {
        collected.set(ms, row);
        added += 1;
      }
    }

    if (!added || !Number.isFinite(oldestMs)) break;
    end = new Date(oldestMs - seconds * 1000);
  }

  const sorted = [...collected.entries()]
    .sort((left, right) => left[0] - right[0])
    .map(([, row]) => row);
  return { candles: finite ? sorted.slice(-limit) : sorted };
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

function mapInstruments(rows) {
  return (Array.isArray(rows) ? rows : [])
    .filter((row) => row && typeof row === 'object' && row.enabled !== false && row.symbol)
    .map((row) => {
      const digits = Number(row.digits) >= 0 ? Number(row.digits) : 5;
      const pipExponent = digits === 5 || digits === 3 ? digits - 1 : digits;
      return {
        symbol: String(row.symbol),
        description: String(row.metadata?.description || row.symbol),
        pipSize: 10 ** -pipExponent,
        contractSize: Number(row.contract_size) || 1,
        digits,
      };
    })
    .sort((left, right) => left.symbol.localeCompare(right.symbol));
}

async function instrumentsPayload() {
  return cached('instruments', 300000, async () => {
    if (!API_KEY) return INSTRUMENTS;
    const payload = await upstreamJson('/api/v1/instruments');
    const mapped = mapInstruments(payload);
    return mapped.length ? mapped : INSTRUMENTS;
  }).catch(() => INSTRUMENTS);
}

app.get('/api/symbols', async (req, res, next) => {
  try {
    res.json({ instruments: await instrumentsPayload(), timeframes: Object.keys(TIMEFRAMES) });
  } catch (error) {
    next(error);
  }
});

async function dailyCloses(symbol) {
  return cached(`daily:${symbol}`, 300000, async () => {
    const data = API_KEY
      ? await authenticatedCandles(symbol, 'D1', 'bid', 3)
      : await publicCandles(symbol, 'D1', 'bid', 3);
    return normalizeCandles(data && data.candles).map((row) => row.close);
  }).catch(() => []);
}

app.get('/api/quotes', async (req, res, next) => {
  try {
    const requested = parseQuoteSymbols(req.query.symbols);
    let rows = [];

    try {
      if (API_KEY && requested.length) {
        const query = requested.map((symbol) => `symbol=${encodeURIComponent(symbol)}`).join('&');
        const payload = await cached(`quotes:auth:${query}`, 1000, () =>
          upstreamJson(`/api/v1/quotes?${query}`),
        );
        rows = Array.isArray(payload) ? payload : [];
      } else {
        const payload = await cached('quotes', 1000, () => upstreamJson('/api/v1/public/quotes'));
        rows = Array.isArray(payload) ? payload : [];
      }
    } catch {
      rows = [];
    }

    const symbols = requested.length
      ? requested
      : [...new Set(rows.map((quote) => normalizeSymbol(quote.symbol)))];

    const quotes = [];
    for (const symbol of symbols) {
      const row =
        rows.find((quote) => normalizeSymbol(quote.symbol) === symbol) ||
        rows.find((quote) => normalizeSymbol(quote.symbol).replace(/M$/, '') === symbol);
      const bid = Number(row?.bid) || 0;
      const ask = Number(row?.ask) || 0;
      const closes = await dailyCloses(symbol);
      const prev = closes.length > 1 ? closes[closes.length - 2] : null;
      let last =
        Number(row?.last) > 0 ? Number(row.last) : bid && ask ? (bid + ask) / 2 : bid || ask;
      if (!last) last = closes[closes.length - 1] ?? 0;
      if (!last) continue;
      quotes.push({
        ...(row || {}),
        symbol,
        bid: bid || last,
        ask: ask || last,
        last,
        change: prev ? last - prev : null,
        change_percent: prev ? ((last - prev) / prev) * 100 : null,
      });
    }

    res.json({ quotes, fetchedAt: new Date().toISOString() });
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
    if (!timeframeSeconds(timeframe)) {
      return res.status(400).json({ error: `Unsupported timeframe ${timeframe}` });
    }
    if (priceType !== 'bid' && priceType !== 'ask') {
      return res.status(400).json({ error: 'price_type must be bid or ask' });
    }

    const customTimeframe = !STANDARD_TIMEFRAMES.has(timeframe);
    if (customTimeframe && !API_KEY) {
      return res
        .status(400)
        .json({ error: `Custom timeframe ${timeframe} requires an authenticated Meridian plan` });
    }

    const fullHistory = String(req.query.full || '') === '1' && Boolean(API_KEY);
    const maximum = API_KEY ? FULL_HISTORY_MAX : MAX_LIMIT_PUBLIC;
    const limit = fullHistory
      ? Infinity
      : Math.max(1, Math.min(Number.isFinite(requestedLimit) ? Math.floor(requestedLimit) : DEFAULT_LIMIT, maximum));
    const cacheKey = `candles:${symbol}:${timeframe}:${priceType}:${fullHistory ? 'full' : limit}:${API_KEY ? 'key' : 'public'}`;

    const payload = await cached(cacheKey, 5000, async () => {
      let source = 'meridian';
      let data;
      if (API_KEY) {
        try {
          data = await authenticatedCandlesPaged(symbol, timeframe, priceType, limit);
        } catch (error) {
          if (customTimeframe || !PUBLIC_SYMBOLS.has(symbol)) throw error;
          source = 'public-fallback';
          data = await publicCandles(
            symbol,
            timeframe,
            priceType,
            Number.isFinite(limit) ? Math.min(limit, MAX_LIMIT_PUBLIC) : MAX_LIMIT_PUBLIC,
          );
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

function requireApiKey(res) {
  if (API_KEY) return true;
  res
    .status(503)
    .json({ error: 'Alerts and the economic calendar require an authenticated Meridian plan' });
  return false;
}

app.get('/api/alerts', async (req, res, next) => {
  if (!requireApiKey(res)) return;
  try {
    const query = new URLSearchParams();
    for (const name of ['status', 'limit']) {
      const value = req.query[name];
      if (value) query.set(name, String(value));
    }
    const suffix = query.toString() ? `?${query.toString()}` : '';
    res.json(await upstreamJson(`/api/v1/alerts${suffix}`));
  } catch (error) {
    next(error);
  }
});

app.post('/api/alerts', express.json({ limit: '16kb' }), async (req, res, next) => {
  if (!requireApiKey(res)) return;
  try {
    const payload = await upstreamJson('/api/v1/alerts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(req.body || {}),
    });
    res.status(201).json(payload);
  } catch (error) {
    next(error);
  }
});

app.delete('/api/alerts/:id', async (req, res, next) => {
  if (!requireApiKey(res)) return;
  try {
    const payload = await upstreamJson(`/api/v1/alerts/${encodeURIComponent(req.params.id)}`, {
      method: 'DELETE',
    });
    res.json(payload || { ok: true });
  } catch (error) {
    next(error);
  }
});

app.get('/api/calendar', async (req, res, next) => {
  if (!requireApiKey(res)) return;
  try {
    const query = new URLSearchParams();
    for (const name of ['start', 'end', 'impact']) {
      const value = req.query[name];
      if (value) query.set(name, String(value));
    }
    const currency = req.query.currency;
    for (const value of Array.isArray(currency) ? currency : currency ? [currency] : []) {
      query.append('currency', String(value));
    }
    const suffix = query.toString() ? `?${query.toString()}` : '';
    res.json(
      await cached(`calendar:${suffix}`, 60000, () => upstreamJson(`/api/v1/calendar${suffix}`)),
    );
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


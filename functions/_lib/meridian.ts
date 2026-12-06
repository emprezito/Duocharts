export type Env = {
  MERIDIAN_BASE_URL?: string;
  MERIDIAN_API_KEY?: string;
};

export type Instrument = {
  symbol: string;
  description: string;
  pipSize: number;
  contractSize: number;
  digits: number;
};

export type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export const TIMEFRAMES = ['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1', 'W1'];

const TIMEFRAME_SECONDS: Record<string, number> = {
  M1: 60,
  M5: 300,
  M15: 900,
  M30: 1800,
  H1: 3600,
  H4: 14400,
  D1: 86400,
  W1: 604800,
};

export const INSTRUMENTS: Instrument[] = [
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
  { symbol: 'BTCUSD', description: 'Bitcoin / US Dollar', pipSize: 1, contractSize: 1, digits: 2 },
  { symbol: 'ETHUSD', description: 'Ethereum / US Dollar', pipSize: 1, contractSize: 1, digits: 2 },
  { symbol: 'SOLUSD', description: 'Solana / US Dollar', pipSize: 1, contractSize: 1, digits: 2 },
  { symbol: 'BNBUSD', description: 'BNB / US Dollar', pipSize: 1, contractSize: 1, digits: 2 },
  { symbol: 'XRPUSD', description: 'XRP / US Dollar', pipSize: 1, contractSize: 1, digits: 2 },
  { symbol: 'LTCUSD', description: 'Litecoin / US Dollar', pipSize: 1, contractSize: 1, digits: 2 },
  { symbol: 'BCHUSD', description: 'Bitcoin Cash / US Dollar', pipSize: 1, contractSize: 1, digits: 2 },
];

export const PUBLIC_SYMBOLS = new Set(INSTRUMENTS.map((entry) => entry.symbol));
export const MAX_LIMIT_PUBLIC = 240;
export const MAX_LIMIT_PRIVATE = 5000;
export const DEFAULT_LIMIT = 240;

export class UpstreamError extends Error {
  status: number;
  detail: unknown;

  constructor(message: string, status: number, detail: unknown = null) {
    super(message);
    this.name = 'UpstreamError';
    this.status = status;
    this.detail = detail;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function normalizeSymbol(value: unknown): string {
  return String(value || '').trim().toUpperCase().replace(/[^A-Z0-9._-]/g, '').slice(0, 24);
}

export function normalizeTimeframe(value: unknown): string {
  return String(value || 'H1').trim().toUpperCase();
}

export function parseQuoteSymbols(value: unknown): string[] {
  return String(value || '')
    .split(',')
    .map(normalizeSymbol)
    .filter(Boolean);
}

export function upstreamBase(env: Env): string {
  return (env.MERIDIAN_BASE_URL || 'https://api.meridianfxdata.site').replace(/\/+$/, '');
}

export function hasApiKey(env: Env): boolean {
  return Boolean((env.MERIDIAN_API_KEY || '').trim());
}

export async function upstreamJson(
  env: Env,
  pathname: string,
  timeoutMs = 20000,
): Promise<unknown> {
  const headers = new Headers({ accept: 'application/json' });
  const apiKey = (env.MERIDIAN_API_KEY || '').trim();
  if (apiKey) headers.set('X-API-Key', apiKey);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;

  try {
    response = await fetch(`${upstreamBase(env)}${pathname}`, {
      headers,
      signal: controller.signal,
    });
  } catch (cause) {
    const timedOut = cause instanceof Error && cause.name === 'AbortError';
    throw new UpstreamError(
      timedOut ? 'Market data request timed out' : 'Could not reach the market data feed',
      timedOut ? 504 : 502,
    );
  } finally {
    clearTimeout(timer);
  }

  const text = await response.text();
  let body: unknown = null;

  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }

  if (!response.ok) {
    const record = asRecord(body);
    const detail = record?.detail;
    const detailRecord = asRecord(detail);
    const message =
      (detailRecord && (detailRecord.message || detailRecord.code)) ||
      (typeof detail === 'string' ? detail : null) ||
      `Market data request failed (${response.status})`;
    throw new UpstreamError(String(message), response.status, detail);
  }

  return body;
}

export function publicCandles(
  env: Env,
  symbol: string,
  timeframe: string,
  priceType: string,
  limit: number,
): Promise<unknown> {
  const query = new URLSearchParams({
    symbol,
    timeframe,
    price_type: priceType,
    limit: String(Math.min(limit, MAX_LIMIT_PUBLIC)),
  });
  return upstreamJson(env, `/api/v1/public/candles?${query.toString()}`);
}

export function websocketBase(env: Env): string {
  return upstreamBase(env)
    .replace(/^https:\/\//, 'wss://')
    .replace(/^http:\/\//, 'ws://');
}

export type WsToken = {
  token: string;
  expiresAt: number;
};

export async function issueWsToken(env: Env, origin: string): Promise<WsToken> {
  const apiKey = (env.MERIDIAN_API_KEY || '').trim();

  if (!apiKey) {
    throw new UpstreamError('Streaming requires an authenticated Meridian plan', 503);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  let response: Response;

  try {
    response = await fetch(`${upstreamBase(env)}/api/v1/auth/ws-token`, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'X-API-Key': apiKey,
      },
      body: JSON.stringify({ origin }),
      signal: controller.signal,
    });
  } catch (cause) {
    const timedOut = cause instanceof Error && cause.name === 'AbortError';
    throw new UpstreamError(
      timedOut ? 'Market data request timed out' : 'Could not reach the market data feed',
      timedOut ? 504 : 502,
    );
  } finally {
    clearTimeout(timer);
  }

  const text = await response.text();
  let body: unknown = null;

  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }

  if (!response.ok) {
    const record = asRecord(body);
    const detail = record?.detail;
    const detailRecord = asRecord(detail);
    const message =
      (detailRecord && (detailRecord.message || detailRecord.code)) ||
      (typeof detail === 'string' ? detail : null) ||
      `Could not issue a streaming token (${response.status})`;
    throw new UpstreamError(String(message), response.status, detail);
  }

  const record = asRecord(body);
  const token = String(record?.token || '');

  if (!token) {
    throw new UpstreamError('Could not issue a streaming token', 502);
  }

  return {
    token,
    expiresAt: Number(record?.expires_at || 0),
  };
}

export function authenticatedCandles(
  env: Env,
  symbol: string,
  timeframe: string,
  priceType: string,
  limit: number,
): Promise<unknown> {
  const seconds = TIMEFRAME_SECONDS[timeframe];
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
  return upstreamJson(env, `/api/v1/candles?${query.toString()}`);
}

export function normalizeCandles(rows: unknown): Candle[] {
  const byTime = new Map<number, Candle>();

  for (const value of Array.isArray(rows) ? rows : []) {
    const row = asRecord(value);
    if (!row) continue;

    const rawTime = row.time;
    const ms =
      typeof rawTime === 'number'
        ? rawTime * (rawTime > 1_000_000_000_000 ? 1 : 1000)
        : Date.parse(String(rawTime));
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

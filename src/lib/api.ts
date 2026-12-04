import type { CandleResponse, Instrument, Quote } from '../types';

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: { accept: 'application/json' } });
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
    const message =
      body && typeof body === 'object' && 'error' in body
        ? String((body as { error: unknown }).error)
        : `Request failed (${response.status})`;
    throw new Error(message);
  }
  return body as T;
}

export function loadInstruments(): Promise<{ instruments: Instrument[]; timeframes: string[] }> {
  return getJson('/api/symbols');
}

export async function loadQuotes(symbols: string[]): Promise<Quote[]> {
  const query = symbols.length ? `?symbols=${encodeURIComponent(symbols.join(','))}` : '';
  const payload = await getJson<{ quotes: Quote[] }>(`/api/quotes${query}`);
  return payload.quotes;
}

export function loadCandles(
  symbol: string,
  timeframe: string,
  limit = 5000,
): Promise<CandleResponse> {
  const query = new URLSearchParams({
    symbol,
    timeframe,
    limit: String(limit),
    price_type: 'bid',
  });
  return getJson<CandleResponse>(`/api/candles?${query.toString()}`);
}

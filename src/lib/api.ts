import type { CandleResponse, Instrument, Quote } from '../types';

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { accept: 'application/json', ...(init?.headers ?? {}) },
  });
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

export function loadFullHistory(symbol: string, timeframe: string): Promise<CandleResponse> {
  const query = new URLSearchParams({
    symbol,
    timeframe,
    price_type: 'bid',
    full: '1',
  });
  return getJson<CandleResponse>(`/api/candles?${query.toString()}`);
}

export type PriceAlert = {
  id: string;
  symbol: string;
  direction: 'above' | 'below';
  target_price: number;
  price_type?: string;
  status: 'active' | 'triggered' | 'cancelled' | string;
  armed?: boolean;
  telegram_chat_id?: string | null;
  note?: string | null;
  created_at?: string;
  triggered_at?: string | null;
  triggered_price?: number | null;
};

export type AlertDraft = {
  symbol: string;
  direction: 'above' | 'below';
  target_price: number;
  note?: string;
};

export type CalendarEvent = {
  id: string;
  time: string;
  currency: string;
  country?: string;
  title: string;
  impact: 'low' | 'medium' | 'high' | string;
  actual?: string | null;
  forecast?: string | null;
  previous?: string | null;
};

export type CalendarPayload = {
  count?: number;
  start?: string;
  end?: string;
  events: CalendarEvent[];
};

export async function loadAlerts(status?: string): Promise<PriceAlert[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  const payload = await getJson<{ alerts?: PriceAlert[] } | PriceAlert[]>(`/api/alerts${query}`);
  return Array.isArray(payload) ? payload : (payload.alerts ?? []);
}

export function createAlert(draft: AlertDraft): Promise<{ alert: PriceAlert; reference_price?: number }> {
  return getJson('/api/alerts', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(draft),
  });
}

export function cancelAlert(id: string): Promise<unknown> {
  return getJson(`/api/alerts/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function loadCalendar(
  params: { start?: string; end?: string; impact?: string; currency?: string[] } = {},
): Promise<CalendarPayload> {
  const query = new URLSearchParams();
  if (params.start) query.set('start', params.start);
  if (params.end) query.set('end', params.end);
  if (params.impact) query.set('impact', params.impact);
  for (const currency of params.currency ?? []) query.append('currency', currency);
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return getJson<CalendarPayload>(`/api/calendar${suffix}`);
}

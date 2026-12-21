export type StreamState = 'idle' | 'connecting' | 'live' | 'reconnecting' | 'unavailable';

export type StreamCandle = {
  symbol: string;
  timeframe: string;
  priceType: string;
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type StreamTick = {
  symbol: string;
  bid: number;
  ask: number;
  last: number;
  volume: number;
  timestamp: string;
  timestamp_ms: number;
  received_at: string;
};

export type MarketStreamOptions = {
  symbol: string;
  timeframe: string;
  quoteSymbols?: string[];
  onCandle: (candle: StreamCandle) => void;
  onTick: (tick: StreamTick) => void;
  onState: (state: StreamState) => void;
};

type TokenResponse = {
  token: string;
  expiresAt: number;
  url: string;
  origin: string;
};

const RECONNECT_STEPS = [1000, 2000, 4000, 8000, 15000];
const MAX_ATTEMPTS = 6;
const PING_INTERVAL_MS = 25000;

function normalizeSymbol(value: unknown): string {
  const symbol = String(value || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9._-]/g, '');
  return symbol.length > 3 && symbol.endsWith('M') ? symbol.slice(0, -1) : symbol;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function toNumber(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseStreamCandle(value: unknown): StreamCandle | null {
  const record = asRecord(value);
  if (!record) return null;

  const time = Date.parse(String(record.time || ''));
  if (!Number.isFinite(time)) return null;

  return {
    symbol: normalizeSymbol(record.symbol),
    timeframe: String(record.timeframe || '').toUpperCase(),
    priceType: String(record.price_type || 'bid').toLowerCase(),
    time: Math.floor(time / 1000),
    open: toNumber(record.open),
    high: toNumber(record.high),
    low: toNumber(record.low),
    close: toNumber(record.close),
    volume: toNumber(record.tick_count),
  };
}

function parseStreamTick(value: unknown): StreamTick | null {
  const record = asRecord(value);
  if (!record) return null;

  const bid = toNumber(record.bid);
  const ask = toNumber(record.ask);
  if (!bid && !ask) return null;

  return {
    symbol: normalizeSymbol(record.symbol),
    bid,
    ask,
    last: toNumber(record.last, bid),
    volume: toNumber(record.volume),
    timestamp: String(record.timestamp || ''),
    timestamp_ms: toNumber(record.timestamp_ms),
    received_at: String(record.received_at || ''),
  };
}

async function requestToken(): Promise<
  { ok: true; value: TokenResponse } | { ok: false; permanent: boolean }
> {
  let response: Response;

  try {
    response = await fetch('/api/ws-token', {
      headers: { accept: 'application/json' },
      cache: 'no-store',
    });
  } catch {
    return { ok: false, permanent: false };
  }

  if (!response.ok) {
    return { ok: false, permanent: response.status === 403 || response.status === 503 };
  }

  let payload: Record<string, unknown> | null = null;

  try {
    payload = asRecord(await response.json());
  } catch {
    return { ok: false, permanent: false };
  }

  const token = String(payload?.token || '');
  const url = String(payload?.url || '');

  if (!token || !url) {
    return { ok: false, permanent: false };
  }

  return {
    ok: true,
    value: {
      token,
      url,
      expiresAt: toNumber(payload?.expiresAt),
      origin: String(payload?.origin || ''),
    },
  };
}

export function startMarketStream(options: MarketStreamOptions): () => void {
  let socket: WebSocket | null = null;
  let pingTimer: number | null = null;
  let retryTimer: number | null = null;
  let attempt = 0;
  let closed = false;
  let stopped = false;

  const clearTimers = () => {
    if (pingTimer !== null) {
      window.clearInterval(pingTimer);
      pingTimer = null;
    }
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const scheduleReconnect = () => {
    if (closed || stopped) return;

    if (attempt >= MAX_ATTEMPTS) {
      stopped = true;
      options.onState('unavailable');
      return;
    }

    const delay = RECONNECT_STEPS[Math.min(attempt, RECONNECT_STEPS.length - 1)];
    attempt += 1;
    options.onState('reconnecting');
    retryTimer = window.setTimeout(() => {
      retryTimer = null;
      connect();
    }, delay);
  };

  const connect = async () => {
    if (closed || stopped) return;

    options.onState(attempt === 0 ? 'connecting' : 'reconnecting');

    const issued = await requestToken();

    if (!issued.ok) {
      if (issued.permanent) {
        stopped = true;
        options.onState('unavailable');
        return;
      }
      scheduleReconnect();
      return;
    }

    if (closed || stopped) return;

    const separator = issued.value.url.includes('?') ? '&' : '?';
    const next = new WebSocket(
      `${issued.value.url}${separator}token=${encodeURIComponent(issued.value.token)}`,
    );
    socket = next;

    next.addEventListener('open', () => {
      attempt = 0;
    });

    next.addEventListener('message', (event) => {
      let payload: unknown = null;

      try {
        payload = JSON.parse(String(event.data));
      } catch {
        return;
      }

      const record = asRecord(payload);
      const kind = String(record?.event || '');
      const data = record?.data;

      if (kind === 'connected') {
        const symbols = [normalizeSymbol(options.symbol)];
        for (const extra of options.quoteSymbols ?? []) {
          const normalized = normalizeSymbol(extra);
          if (normalized && !symbols.includes(normalized)) symbols.push(normalized);
        }
        next.send(
          JSON.stringify({
            action: 'subscribe',
            symbols,
            channels: ['tick', 'candle'],
          }),
        );
        return;
      }

      if (kind === 'subscribed') {
        options.onState('live');
        return;
      }

      if (kind === 'tick') {
        const tick = parseStreamTick(data);
        if (!tick) return;
        const subscribed =
          tick.symbol === normalizeSymbol(options.symbol) ||
          (options.quoteSymbols ?? []).some((entry) => normalizeSymbol(entry) === tick.symbol);
        if (subscribed) options.onTick(tick);
        return;
      }

      if (kind === 'candle') {
        const candle = parseStreamCandle(data);
        if (
          candle &&
          candle.symbol === normalizeSymbol(options.symbol) &&
          candle.timeframe === options.timeframe.toUpperCase() &&
          candle.priceType === 'bid'
        ) {
          options.onCandle(candle);
        }
      }
    });

    next.addEventListener('error', () => {
      /* the close handler drives the reconnect */
    });

    next.addEventListener('close', () => {
      if (pingTimer !== null) {
        window.clearInterval(pingTimer);
        pingTimer = null;
      }
      if (socket === next) socket = null;
      scheduleReconnect();
    });

    pingTimer = window.setInterval(() => {
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ action: 'ping' }));
      }
    }, PING_INTERVAL_MS);
  };

  void connect();

  return () => {
    closed = true;
    clearTimers();
    if (socket) {
      socket.close(1000, 'client closed');
      socket = null;
    }
    options.onState('idle');
  };
}

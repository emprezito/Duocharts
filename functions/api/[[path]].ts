import {
  DEFAULT_LIMIT,
  FULL_HISTORY_MAX,
  INSTRUMENTS,
  MAX_LIMIT_PUBLIC,
  PUBLIC_SYMBOLS,
  TIMEFRAMES,
  UpstreamError,
  authenticatedCandles,
  authenticatedCandlesPaged,
  hasApiKey,
  isStandardTimeframe,
  issueWsToken,
  normalizeCandles,
  normalizeSymbol,
  normalizeTimeframe,
  parseQuoteSymbols,
  publicCandles,
  timeframeSeconds,
  upstreamBase,
  upstreamJson,
  websocketBase,
  type Env,
} from '../_lib/meridian';

type PagesContext = {
  request: Request;
  env: Env;
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}

function failure(error: unknown): Response {
  let status = 502;
  let message = 'Market data request failed';

  if (error instanceof UpstreamError) {
    status = error.status;
    message = error.message;
  } else if (error instanceof Error) {
    message = error.message;
  }

  if (status === 429) {
    message = 'The market data rate limit was reached. Try again in a moment.';
  } else if (status >= 500) {
    message = 'The public market data feed is temporarily unavailable. Try again in a moment.';
  }

  return json({ error: message }, status);
}

const memo = new Map<string, { expires: number; value: unknown }>();

function memoized<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = memo.get(key);
  if (hit && hit.expires > Date.now()) return Promise.resolve(hit.value as T);
  return load().then((value) => {
    memo.set(key, { expires: Date.now() + ttlMs, value });
    return value;
  });
}

function hostFamily(hostname: string): string {
  return hostname.toLowerCase().replace(/^www\./, '');
}

function resolveStreamOrigin(request: Request, url: URL): string | null {
  const ownHost = hostFamily(url.hostname);
  const header = request.headers.get('origin');

  const candidate = header?.trim() || url.origin;

  try {
    const parsed = new URL(candidate);
    const local = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';

    if (!local && parsed.protocol !== 'https:') return null;
    if (!local && hostFamily(parsed.hostname) !== ownHost) return null;

    return parsed.origin;
  } catch {
    return null;
  }
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const url = new URL(request.url);
  const method = request.method;
  const alertsWrite = url.pathname.startsWith('/api/alerts') && (method === 'POST' || method === 'DELETE');

  if (method !== 'GET' && !alertsWrite) {
    return json({ error: 'Method not allowed' }, 405);
  }

  try {
    if (url.pathname === '/api/health') {
      return json({
        ok: true,
        mode: hasApiKey(env) ? 'authenticated' : 'public-preview',
        upstream: upstreamBase(env),
        instruments: INSTRUMENTS.length,
        time: new Date().toISOString(),
      });
    }

    if (url.pathname === '/api/symbols') {
      const instruments = await memoized('instruments', 300000, async () => {
        if (!hasApiKey(env)) return INSTRUMENTS;
        const payload = await upstreamJson(env, '/api/v1/instruments');
        const rows = Array.isArray(payload) ? (payload as Record<string, unknown>[]) : [];
        const mapped = rows
          .filter((row) => row && typeof row === 'object' && row.enabled !== false && row.symbol)
          .map((row) => {
            const digits = Number(row.digits) >= 0 ? Number(row.digits) : 5;
            const pipExponent = digits === 5 || digits === 3 ? digits - 1 : digits;
            const metadata = (row.metadata ?? {}) as Record<string, unknown>;
            return {
              symbol: String(row.symbol),
              description: String(metadata.description || row.symbol),
              pipSize: 10 ** -pipExponent,
              contractSize: Number(row.contract_size) || 1,
              digits,
            };
          })
          .sort((left, right) => left.symbol.localeCompare(right.symbol));
        return mapped.length ? mapped : INSTRUMENTS;
      }).catch(() => INSTRUMENTS);
      return json({ instruments, timeframes: TIMEFRAMES });
    }

    if (url.pathname === '/api/quotes') {
      const requested = parseQuoteSymbols(url.searchParams.get('symbols'));
      let rows: Record<string, unknown>[] = [];

      try {
        if (hasApiKey(env) && requested.length) {
          const query = requested.map((symbol) => `symbol=${encodeURIComponent(symbol)}`).join('&');
          const payload = await memoized(`quotes:auth:${query}`, 1000, () =>
            upstreamJson(env, `/api/v1/quotes?${query}`),
          );
          rows = Array.isArray(payload) ? (payload as Record<string, unknown>[]) : [];
        } else {
          const payload = await memoized('quotes:public', 1000, () =>
            upstreamJson(env, '/api/v1/public/quotes'),
          );
          rows = Array.isArray(payload) ? (payload as Record<string, unknown>[]) : [];
        }
      } catch {
        rows = [];
      }

      const symbols = requested.length
        ? requested
        : [...new Set(rows.map((quote) => normalizeSymbol(quote.symbol)))];

      const quotes: Record<string, unknown>[] = [];
      for (const symbol of symbols) {
        const row =
          rows.find((quote) => normalizeSymbol(quote.symbol) === symbol) ||
          rows.find((quote) => normalizeSymbol(quote.symbol).replace(/M$/, '') === symbol);
        const bid = Number(row?.bid) || 0;
        const ask = Number(row?.ask) || 0;
        const closes = await memoized(`daily:${symbol}`, 300000, async () => {
          const data = hasApiKey(env)
            ? await authenticatedCandles(env, symbol, 'D1', 'bid', 3)
            : await publicCandles(env, symbol, 'D1', 'bid', 3);
          return normalizeCandles(
            data && typeof data === 'object' && 'candles' in data
              ? (data as { candles: unknown }).candles
              : [],
          ).map((entry) => entry.close);
        }).catch(() => [] as number[]);
        const prev = closes.length > 1 ? closes[closes.length - 2] : null;
        let last =
          Number(row?.last) > 0 ? Number(row?.last) : bid && ask ? (bid + ask) / 2 : bid || ask;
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

      return json({ quotes, fetchedAt: new Date().toISOString() });
    }

    if (url.pathname === '/api/candles') {
      const symbol = normalizeSymbol(url.searchParams.get('symbol'));
      const timeframe = normalizeTimeframe(url.searchParams.get('timeframe'));
      const priceType = String(url.searchParams.get('price_type') || 'bid').toLowerCase();
      const requestedLimit = Number(url.searchParams.get('limit') || DEFAULT_LIMIT);

      if (!symbol) {
        return json({ error: 'A symbol is required' }, 400);
      }
      if (!timeframeSeconds(timeframe)) {
        return json({ error: `Unsupported timeframe ${timeframe}` }, 400);
      }
      if (priceType !== 'bid' && priceType !== 'ask') {
        return json({ error: 'price_type must be bid or ask' }, 400);
      }

      const customTimeframe = !isStandardTimeframe(timeframe);
      if (customTimeframe && !hasApiKey(env)) {
        return json(
          { error: `Custom timeframe ${timeframe} requires an authenticated Meridian plan` },
          400,
        );
      }

      const fullHistory = url.searchParams.get('full') === '1' && hasApiKey(env);
      const maximum = hasApiKey(env) ? FULL_HISTORY_MAX : MAX_LIMIT_PUBLIC;
      const limit = fullHistory
        ? Infinity
        : Math.max(
            1,
            Math.min(
              Number.isFinite(requestedLimit) ? Math.floor(requestedLimit) : DEFAULT_LIMIT,
              maximum,
            ),
          );

      let source = 'meridian';
      let data: unknown;

      if (hasApiKey(env)) {
        try {
          data = await authenticatedCandlesPaged(env, symbol, timeframe, priceType, limit);
        } catch (error) {
          if (customTimeframe || !PUBLIC_SYMBOLS.has(symbol)) throw error;
          source = 'public-fallback';
          data = await publicCandles(env, symbol, timeframe, priceType, Math.min(limit, MAX_LIMIT_PUBLIC));
        }
      } else {
        if (!PUBLIC_SYMBOLS.has(symbol)) {
          return json({ error: `${symbol} requires an authenticated Meridian plan` }, 400);
        }
        source = 'public';
        data = await publicCandles(env, symbol, timeframe, priceType, limit);
      }

      const rows =
        data && typeof data === 'object' && 'candles' in data
          ? (data as { candles: unknown }).candles
          : [];

      return json({
        symbol,
        timeframe,
        priceType,
        source,
        candles: normalizeCandles(rows),
        fetchedAt: new Date().toISOString(),
      });
    }

    if (url.pathname === '/api/alerts') {
      if (!hasApiKey(env)) {
        return json({ error: 'Alerts require an authenticated Meridian plan' }, 503);
      }
      if (method === 'GET') {
        const query = new URLSearchParams();
        for (const name of ['status', 'limit']) {
          const value = url.searchParams.get(name);
          if (value) query.set(name, value);
        }
        const suffix = query.toString() ? `?${query.toString()}` : '';
        return json(await upstreamJson(env, `/api/v1/alerts${suffix}`));
      }
      if (method === 'POST') {
        const body = await request.text();
        const payload = await upstreamJson(env, '/api/v1/alerts', 20000, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: body || '{}',
        });
        return json(payload, 201);
      }
      return json({ error: 'Method not allowed' }, 405);
    }

    if (url.pathname.startsWith('/api/alerts/') && method === 'DELETE') {
      if (!hasApiKey(env)) {
        return json({ error: 'Alerts require an authenticated Meridian plan' }, 503);
      }
      const alertId = decodeURIComponent(url.pathname.slice('/api/alerts/'.length));
      if (!alertId) return json({ error: 'An alert id is required' }, 400);
      const payload = await upstreamJson(
        env,
        `/api/v1/alerts/${encodeURIComponent(alertId)}`,
        20000,
        { method: 'DELETE' },
      );
      return json(payload ?? { ok: true });
    }

    if (url.pathname === '/api/calendar') {
      if (!hasApiKey(env)) {
        return json({ error: 'The economic calendar requires an authenticated Meridian plan' }, 503);
      }
      const query = new URLSearchParams();
      for (const name of ['start', 'end', 'impact']) {
        const value = url.searchParams.get(name);
        if (value) query.set(name, value);
      }
      for (const value of url.searchParams.getAll('currency')) {
        query.append('currency', value);
      }
      const suffix = query.toString() ? `?${query.toString()}` : '';
      return json(await upstreamJson(env, `/api/v1/calendar${suffix}`));
    }

    if (url.pathname === '/api/ws-token') {
      if (!hasApiKey(env)) {
        return json({ error: 'Streaming requires an authenticated Meridian plan' }, 503);
      }

      const origin = resolveStreamOrigin(request, url);

      if (!origin) {
        return json({ error: 'Streaming is only available from the NoizLabs app' }, 403);
      }

      const issued = await issueWsToken(env, origin);

      return json({
        token: issued.token,
        expiresAt: issued.expiresAt,
        url: `${websocketBase(env)}/ws/v1/market`,
        origin,
      });
    }

    return json({ error: 'Not found' }, 404);
  } catch (error) {
    return failure(error);
  }
}

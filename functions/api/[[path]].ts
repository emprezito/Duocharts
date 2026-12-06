import {
  DEFAULT_LIMIT,
  INSTRUMENTS,
  MAX_LIMIT_PRIVATE,
  MAX_LIMIT_PUBLIC,
  PUBLIC_SYMBOLS,
  TIMEFRAMES,
  UpstreamError,
  authenticatedCandles,
  hasApiKey,
  issueWsToken,
  normalizeCandles,
  normalizeSymbol,
  normalizeTimeframe,
  parseQuoteSymbols,
  publicCandles,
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

  if (request.method !== 'GET') {
    return json({ error: 'Method not allowed' }, 405);
  }

  const url = new URL(request.url);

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
      return json({ instruments: INSTRUMENTS, timeframes: TIMEFRAMES });
    }

    if (url.pathname === '/api/quotes') {
      const requested = parseQuoteSymbols(url.searchParams.get('symbols'));
      const payload = await upstreamJson(env, '/api/v1/public/quotes');
      const rows = Array.isArray(payload) ? payload : [];
      const quotes = requested.length
        ? rows.filter((quote) => {
            if (!quote || typeof quote !== 'object') return false;
            const symbol = (quote as { symbol?: unknown }).symbol;
            return requested.includes(normalizeSymbol(symbol));
          })
        : rows;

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
      if (!TIMEFRAMES.includes(timeframe)) {
        return json({ error: `Unsupported timeframe ${timeframe}` }, 400);
      }
      if (priceType !== 'bid' && priceType !== 'ask') {
        return json({ error: 'price_type must be bid or ask' }, 400);
      }

      const maximum = hasApiKey(env) ? MAX_LIMIT_PRIVATE : MAX_LIMIT_PUBLIC;
      const limit = Math.max(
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
          data = await authenticatedCandles(env, symbol, timeframe, priceType, limit);
        } catch (error) {
          if (!PUBLIC_SYMBOLS.has(symbol)) throw error;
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

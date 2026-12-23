import type { Candle, Instrument, Quote } from '../types';
import { symbolLogoUrls } from '../lib/symbolIcons';
import type {
  Bar,
  DatafeedConfiguration,
  DatafeedErrorCallback,
  HistoryCallback,
  IBasicDataFeed,
  IDatafeedQuotesApi,
  LibrarySymbolInfo,
  OnReadyCallback,
  PeriodParams,
  QuoteData,
  QuotesCallback,
  QuotesErrorCallback,
  RealtimeCallback,
  ResetCacheCallback,
  ResolveCallback,
  ResolutionString,
  SearchSymbolsCallback,
} from './types';

export const ADVANCED_CHART_RESOLUTIONS: ResolutionString[] = [
  '1',
  '5',
  '15',
  '30',
  '60',
  '240',
  '1D',
  '1W',
];

const MINUTES_PER_DAY = 1440;
const MAX_TIMEFRAME_MINUTES = 366 * MINUTES_PER_DAY;

/**
 * Resolutions enabled for custom intervals in the UI. The menu itself is driven by
 * `ADVANCED_CHART_RESOLUTIONS`; this list only decides which typed intervals are selectable.
 */
const SYMBOL_RESOLUTIONS: ResolutionString[] = (() => {
  const values = new Set<string>(ADVANCED_CHART_RESOLUTIONS);
  for (let minutes = 1; minutes <= 120; minutes += 1) values.add(String(minutes));
  for (let hours = 2; hours <= 24; hours += 1) values.add(String(hours * 60));
  for (let days = 1; days <= 31; days += 1) values.add(`${days}D`);
  for (const days of [35, 40, 45, 50, 60, 90, 120, 180, 240, 365, 366]) {
    values.add(`${days}D`);
  }
  for (let weeks = 1; weeks <= 4; weeks += 1) values.add(`${weeks}W`);
  for (let months = 1; months <= 12; months += 1) values.add(`${months}M`);
  return [...values];
})();

/** Maps a Meridian timeframe (`M{n}`, `H{n}`, `D{n}`, `W1`) to a TradingView resolution. */
export function resolutionForTimeframe(timeframe: string): ResolutionString {
  const match = /^([MHDW])(\d+)$/i.exec(timeframe.trim());
  if (!match) return '60';
  const count = Number(match[2]);
  switch (match[1].toUpperCase()) {
    case 'M':
      return String(count);
    case 'H':
      return String(count * 60);
    case 'D':
      return `${count}D`;
    case 'W':
      return count === 1 ? '1W' : `${count * 7}D`;
    default:
      return '60';
  }
}

/**
 * Maps a TradingView resolution to a Meridian timeframe.
 * Meridian accepts any `M{n}`, `H{n}` or `D{n}` between 1 minute and 366 days, plus `W1`.
 * Months are approximated as 30 days because Meridian has no calendar-month interval.
 */
export function timeframeForResolution(resolution: ResolutionString): string | null {
  const match = /^(\d*)([SMHDW]?)$/i.exec(resolution.trim());
  if (!match) return null;
  const count = Math.max(1, Number(match[1] || 1));
  const unit = match[2].toUpperCase();

  let minutes: number;
  if (unit === '') minutes = count;
  else if (unit === 'S') minutes = count / 60;
  else if (unit === 'H') minutes = count * 60;
  else if (unit === 'D') minutes = count * MINUTES_PER_DAY;
  else if (unit === 'W') minutes = count * 7 * MINUTES_PER_DAY;
  else if (unit === 'M') minutes = count * 30 * MINUTES_PER_DAY;
  else return null;

  if (!Number.isFinite(minutes) || minutes < 1 || minutes > MAX_TIMEFRAME_MINUTES) return null;
  if (unit === 'W' && count === 1) return 'W1';
  if (minutes % MINUTES_PER_DAY === 0) return `D${minutes / MINUTES_PER_DAY}`;
  if (minutes % 60 === 0) return `H${minutes / 60}`;
  return `M${Math.round(minutes)}`;
}

export type ReplaySnapshot = {
  symbol: string;
  description: string;
  digits: number;
  instruments: Instrument[];
  candles: Candle[];
  cursor: number;
};

export type ReplayDataSource = {
  loadCandles?: (symbol: string, timeframe: string) => Promise<Candle[]>;
  loadQuotes?: (symbols: string[]) => Promise<Quote[]>;
};

type ReplaySubscriber = {
  resolution: ResolutionString;
  onRealtime: RealtimeCallback;
  onReset: ResetCacheCallback;
};

const CRYPTO_SYMBOL = /^(BTC|ETH|SOL|BNB|XRP|LTC|BCH)[A-Z]*$/;
const DAY_SECONDS = 86400;
const QUOTES_POLL_MS = 5000;
const FIRST_REQUEST_BARS = 5000;

function firstIndexAtOrAfter(candles: Candle[], time: number, lastIndex: number): number {
  let low = 0;
  let high = lastIndex;
  let result = lastIndex + 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (candles[mid].time >= time) {
      result = mid;
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }
  return result;
}

function symbolType(symbol: string): string {
  return CRYPTO_SYMBOL.test(symbol) ? 'crypto' : 'forex';
}

function isDailyOrHigher(resolution: ResolutionString): boolean {
  const match = /^(\d*)([DWM]?)$/i.exec(resolution.trim());
  if (!match) return false;
  const unit = match[2].toUpperCase();
  return unit === 'D' || unit === 'W' || unit === 'M';
}

function alignTime(time: number, resolution: ResolutionString): number {
  return isDailyOrHigher(resolution) ? Math.floor(time / DAY_SECONDS) * DAY_SECONDS : time;
}

function toBar(candle: Candle, resolution: ResolutionString): Bar {
  return {
    time: alignTime(candle.time, resolution) * 1000,
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
    volume: candle.volume,
  };
}

export class ReplayDatafeed implements IBasicDataFeed, IDatafeedQuotesApi {
  private readonly subscribers = new Map<string, ReplaySubscriber>();
  private readonly symbolCandles = new Map<string, Candle[]>();
  private readonly quoteTimers = new Map<string, number>();
  private lastDeliveredTime = 0;

  constructor(
    private readonly getSnapshot: () => ReplaySnapshot,
    private readonly source: ReplayDataSource = {},
  ) {}

  onReady(callback: OnReadyCallback): void {
    const configuration: DatafeedConfiguration = {
      supported_resolutions: ADVANCED_CHART_RESOLUTIONS,
      exchanges: [{ value: 'MERIDIAN', name: 'Meridian FX', desc: 'Meridian FX' }],
      symbols_types: [
        { name: 'Forex', value: 'forex' },
        { name: 'Crypto', value: 'crypto' },
      ],
      supports_time: true,
    };
    window.setTimeout(() => callback(configuration), 0);
  }

  searchSymbols(
    userInput: string,
    _exchange: string,
    symbolTypeFilter: string,
    onResultReadyCallback: SearchSymbolsCallback,
  ): void {
    const snapshot = this.getSnapshot();
    const query = userInput.trim().toLowerCase();
    const items = snapshot.instruments
      .filter(
        (instrument) =>
          !query ||
          instrument.symbol.toLowerCase().includes(query) ||
          instrument.description.toLowerCase().includes(query),
      )
      .map((instrument) => ({
        symbol: instrument.symbol,
        description: instrument.description,
        exchange: 'MERIDIAN',
        ticker: instrument.symbol,
        type: symbolTypeFilter || symbolType(instrument.symbol),
        logo_urls: symbolLogoUrls(instrument.symbol),
      }));
    onResultReadyCallback(items);
  }

  resolveSymbol(
    symbolName: string,
    onSymbolResolvedCallback: ResolveCallback,
    onResolveErrorCallback: DatafeedErrorCallback,
  ): void {
    const snapshot = this.getSnapshot();
    const instrument =
      snapshot.instruments.find(
        (entry) => entry.symbol.toLowerCase() === symbolName.toLowerCase(),
      ) ??
      (symbolName === snapshot.symbol
        ? {
            symbol: snapshot.symbol,
            description: snapshot.description,
            digits: snapshot.digits,
          }
        : null);

    if (!instrument) {
      window.setTimeout(() => onResolveErrorCallback(`Unknown symbol ${symbolName}`), 0);
      return;
    }

    const info: LibrarySymbolInfo = {
      name: instrument.symbol,
      ticker: instrument.symbol,
      description: instrument.description,
      type: symbolType(instrument.symbol),
      logo_urls: symbolLogoUrls(instrument.symbol),
      session: '24x7',
      timezone: 'Etc/UTC',
      exchange: 'MERIDIAN',
      listed_exchange: 'MERIDIAN',
      minmov: 1,
      pricescale: 10 ** instrument.digits,
      has_intraday: true,
      has_daily: true,
      has_weekly_and_monthly: true,
      intraday_multipliers: ['1', '5', '15', '30', '60', '240'],
      supported_resolutions: SYMBOL_RESOLUTIONS,
      volume_precision: 0,
      data_status: 'streaming',
      format: 'price',
      currency_code: 'USD',
    };
    window.setTimeout(() => onSymbolResolvedCallback(info), 0);
  }

  getBars(
    symbolInfo: LibrarySymbolInfo,
    resolution: ResolutionString,
    periodParams: PeriodParams,
    onHistoryCallback: HistoryCallback,
    onErrorCallback: DatafeedErrorCallback,
  ): void {
    const snapshot = this.getSnapshot();
    const tipIndex = Math.min(snapshot.cursor, snapshot.candles.length - 1);
    const tipTime = snapshot.candles[tipIndex]?.time ?? Infinity;
    const isMainSeries = symbolInfo.name === snapshot.symbol;

    if (isMainSeries) {
      this.respondWithBars(snapshot.candles, tipIndex, resolution, periodParams, onHistoryCallback, true);
      return;
    }

    const cacheKey = `${symbolInfo.name}|${resolution}`;
    const cached = this.symbolCandles.get(cacheKey);
    if (cached) {
      this.respondWithBars(cached, lastIndexAtOrBefore(cached, tipTime), resolution, periodParams, onHistoryCallback, false);
      return;
    }

    const timeframe = timeframeForResolution(resolution);
    const loader = this.source.loadCandles;
    if (!loader || !timeframe) {
      window.setTimeout(() => onHistoryCallback([], { noData: true }), 0);
      return;
    }

    loader(symbolInfo.name, timeframe)
      .then((loaded) => {
        this.symbolCandles.set(cacheKey, loaded);
        this.respondWithBars(loaded, lastIndexAtOrBefore(loaded, tipTime), resolution, periodParams, onHistoryCallback, false);
      })
      .catch((cause: unknown) => {
        onErrorCallback(cause instanceof Error ? cause.message : String(cause));
      });
  }

  private respondWithBars(
    candles: Candle[],
    lastIndex: number,
    resolution: ResolutionString,
    periodParams: PeriodParams,
    onHistoryCallback: HistoryCallback,
    trackDelivery: boolean,
  ): void {
    if (lastIndex < 0) {
      window.setTimeout(() => onHistoryCallback([], { noData: true }), 0);
      return;
    }

    const firstRequest = periodParams.firstDataRequest;
    const startIndex = firstRequest
      ? Math.max(0, lastIndex - FIRST_REQUEST_BARS + 1)
      : firstIndexAtOrAfter(candles, periodParams.from, lastIndex);

    const byTime = new Map<number, Bar>();
    for (let index = startIndex; index <= lastIndex; index += 1) {
      const candle = candles[index];
      const time = alignTime(candle.time, resolution);
      if (!firstRequest && (time < periodParams.from || time > periodParams.to)) continue;
      byTime.set(time, toBar(candle, resolution));
    }

    const bars = [...byTime.values()].sort((left, right) => left.time - right.time);
    if (!bars.length) {
      window.setTimeout(() => onHistoryCallback([], { noData: true }), 0);
      return;
    }
    if (trackDelivery) {
      this.lastDeliveredTime = Math.max(this.lastDeliveredTime, bars[bars.length - 1].time / 1000);
    }
    window.setTimeout(() => onHistoryCallback(bars, { noData: false }), 0);
  }

  subscribeBars(
    _symbolInfo: LibrarySymbolInfo,
    resolution: ResolutionString,
    onRealtimeCallback: RealtimeCallback,
    subscriberUID: string,
    onResetCacheNeededCallback: ResetCacheCallback,
  ): void {
    this.subscribers.set(subscriberUID, {
      resolution,
      onRealtime: onRealtimeCallback,
      onReset: onResetCacheNeededCallback,
    });
  }

  unsubscribeBars(subscriberUID: string): void {
    this.subscribers.delete(subscriberUID);
  }

  /**
   * Streams every bar between the last delivered bar and the replay playhead
   * through the realtime callback. The library updates the last bar when the
   * time matches and appends a new one when it is newer.
   */
  pushToCursor(): void {
    const subscriber = this.subscribers.values().next().value as ReplaySubscriber | undefined;
    if (!subscriber) return;

    const snapshot = this.getSnapshot();
    const tip = Math.min(snapshot.cursor, snapshot.candles.length - 1);
    if (tip < 0) return;

    const { resolution } = subscriber;
    for (let index = 0; index <= tip; index += 1) {
      const candle = snapshot.candles[index];
      const time = alignTime(candle.time, resolution);
      if (time < this.lastDeliveredTime) continue;
      if (time === this.lastDeliveredTime && index !== tip) continue;
      this.lastDeliveredTime = time;
      const bar = toBar(candle, resolution);
      for (const entry of this.subscribers.values()) entry.onRealtime(bar);
    }
  }

  getQuotes(
    symbols: string[],
    onDataCallback: QuotesCallback,
    onErrorCallback: QuotesErrorCallback,
  ): void {
    this.fetchQuotes(symbols)
      .then(onDataCallback)
      .catch((cause: unknown) =>
        onErrorCallback(cause instanceof Error ? cause.message : String(cause)),
      );
  }

  subscribeQuotes(
    symbols: string[],
    fastSymbols: string[],
    onRealtimeCallback: QuotesCallback,
    listenerGUID: string,
  ): void {
    this.unsubscribeQuotes(listenerGUID);
    const all = [...new Set([...symbols, ...fastSymbols])];
    const tick = () => {
      void this.fetchQuotes(all).then(onRealtimeCallback).catch(() => undefined);
    };
    tick();
    this.quoteTimers.set(listenerGUID, window.setInterval(tick, QUOTES_POLL_MS));
  }

  unsubscribeQuotes(listenerGUID: string): void {
    const timer = this.quoteTimers.get(listenerGUID);
    if (timer !== undefined) {
      window.clearInterval(timer);
      this.quoteTimers.delete(listenerGUID);
    }
  }

  private async fetchQuotes(symbols: string[]): Promise<QuoteData[]> {
    if (!symbols.length) return [];
    const loader = this.source.loadQuotes;
    if (!loader) return symbols.map((symbol) => ({ s: 'error' as const, n: symbol, v: {} }));

    let quotes: Quote[] = [];
    try {
      quotes = await loader(symbols);
    } catch {
      quotes = [];
    }

    const instruments = this.getSnapshot().instruments;
    return symbols.map((symbol): QuoteData => {
      const quote = quotes.find((entry) => entry.symbol === symbol);
      if (!quote) return { s: 'error', n: symbol, v: {} };
      return {
        s: 'ok',
        n: symbol,
        v: {
          ch: quote.change ?? undefined,
          chp: quote.change_percent ?? undefined,
          short_name: symbol,
          exchange: 'MERIDIAN',
          description: instruments.find((entry) => entry.symbol === symbol)?.description,
          lp: quote.last,
          ask: quote.ask,
          bid: quote.bid,
          volume: quote.volume,
        },
      };
    });
  }

  getServerTime(callback: (time: number) => void): void {
    callback(Math.floor(Date.now() / 1000));
  }

  dispose(): void {
    for (const timer of this.quoteTimers.values()) window.clearInterval(timer);
    this.quoteTimers.clear();
    this.subscribers.clear();
  }
}

function lastIndexAtOrBefore(candles: Candle[], time: number): number {
  let last = candles.length - 1;
  while (last >= 0 && candles[last].time > time) last -= 1;
  return last;
}

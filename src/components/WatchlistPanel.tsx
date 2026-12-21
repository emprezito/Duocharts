import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader2, Plus, X } from 'lucide-react';
import { loadQuotes } from '../lib/api';
import { formatPercent, formatPrice } from '../lib/format';
import type { StreamTick } from '../lib/stream';
import { PairIcon } from './PairIcon';
import { PairDetails } from './PairDetails';
import type { Instrument, Quote } from '../types';

export type WatchlistPanelProps = {
  instruments: Instrument[];
  activeSymbol: string;
  symbols: string[];
  onSymbolsChange: (symbols: string[]) => void;
  ticks: Record<string, StreamTick>;
  streamLive: boolean;
  onSelectSymbol: (symbol: string) => void;
  onClose: () => void;
};

type Category = 'all' | 'fx' | 'metals' | 'crypto';

const QUOTES_REFRESH_MS = 5000;
const QUOTES_REFRESH_LIVE_MS = 30000;

const CATEGORIES: { value: Category; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'fx', label: 'FX' },
  { value: 'metals', label: 'Metals' },
  { value: 'crypto', label: 'Crypto' },
];

function categoryFor(symbol: string): Exclude<Category, 'all'> {
  if (/^(XAU|XAG)/.test(symbol)) return 'metals';
  if (/^(BTC|ETH|SOL|BNB|XRP|LTC|BCH)/.test(symbol)) return 'crypto';
  return 'fx';
}

function tickLast(tick: StreamTick): number {
  if (tick.last > 0) return tick.last;
  if (tick.bid && tick.ask) return (tick.bid + tick.ask) / 2;
  return tick.bid || tick.ask;
}

export function mergeQuote(
  symbol: string,
  quote: Quote | null,
  tick: StreamTick | undefined,
): Quote | null {
  if (!quote && !tick) return null;
  const last = tick ? tickLast(tick) : 0;
  if (!quote) {
    return {
      symbol,
      bid: tick?.bid ?? 0,
      ask: tick?.ask ?? 0,
      last,
      volume: tick?.volume ?? 0,
      provider: 'Meridian',
      timestamp: tick?.timestamp ?? '',
      timestamp_ms: tick?.timestamp_ms ?? 0,
      received_at: tick?.received_at ?? '',
      change: null,
      change_percent: null,
    };
  }
  return {
    ...quote,
    bid: tick?.bid || quote.bid,
    ask: tick?.ask || quote.ask,
    last: last || quote.last,
  };
}

export function WatchlistPanel({
  instruments,
  activeSymbol,
  symbols,
  onSymbolsChange,
  ticks,
  streamLive,
  onSelectSymbol,
  onClose,
}: WatchlistPanelProps) {
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category>('all');
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const addButtonRef = useRef<HTMLButtonElement | null>(null);

  const symbolsKey = symbols.join(',');

  useEffect(() => {
    if (!symbolsKey) {
      setLoading(false);
      return undefined;
    }
    let alive = true;
    const request = () => {
      loadQuotes(symbolsKey.split(','))
        .then((rows) => {
          if (!alive) return;
          setQuotes(rows);
          setError('');
        })
        .catch((cause) => {
          if (alive) setError(cause instanceof Error ? cause.message : 'Could not load quotes');
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    };
    request();
    const timer = window.setInterval(
      request,
      streamLive ? QUOTES_REFRESH_LIVE_MS : QUOTES_REFRESH_MS,
    );
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [streamLive, symbolsKey]);

  useEffect(() => {
    if (!pickerOpen) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (pickerRef.current?.contains(target) || addButtonRef.current?.contains(target)) return;
      setPickerOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPickerOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [pickerOpen]);

  const available = useMemo(() => {
    const search = query.trim().toLowerCase();
    return instruments.filter((instrument) => {
      if (category !== 'all' && categoryFor(instrument.symbol) !== category) return false;
      if (!search) return true;
      return (
        instrument.symbol.toLowerCase().includes(search) ||
        instrument.description.toLowerCase().includes(search)
      );
    });
  }, [category, instruments, query]);

  const quoteFor = (symbol: string) =>
    mergeQuote(
      symbol,
      quotes.find((entry) => entry.symbol === symbol) ?? null,
      ticks[symbol],
    );

  const renderQuote = (symbol: string) => {
    const instrument = instruments.find((entry) => entry.symbol === symbol);
    const digits = instrument?.digits ?? 2;
    const quote = quoteFor(symbol);
    const last = quote && Number.isFinite(quote.last) && quote.last > 0 ? quote.last : null;
    const absolute = quote && Number.isFinite(quote.change) ? Number(quote.change) : null;
    const change = quote && Number.isFinite(quote.change_percent) ? quote.change_percent : null;
    const direction = change === null ? 'watch-flat' : change >= 0 ? 'is-up' : 'is-down';

    return (
      <div className={`watch-row ${symbol === activeSymbol ? 'is-active' : ''}`} key={symbol}>
        <button type="button" className="watch-select" onClick={() => onSelectSymbol(symbol)}>
          <span className="watch-symbol">
            <PairIcon symbol={symbol} size={18} />
            {symbol}
          </span>
          <span className="watch-last">{last === null ? '—' : formatPrice(last, digits)}</span>
          <span className={`watch-chg ${direction}`}>
            {absolute === null ? '—' : formatPrice(absolute, digits)}
          </span>
          <span className={`watch-change ${direction}`}>
            {change === null ? '—' : formatPercent(change)}
          </span>
        </button>
        <button
          type="button"
          className="watch-remove"
          aria-label={`Remove ${symbol}`}
          onClick={() => onSymbolsChange(symbols.filter((entry) => entry !== symbol))}
        >
          <X size={13} />
        </button>
      </div>
    );
  };

  return (
    <aside className="chart-panel" aria-label="Watchlist">
      <header className="chart-panel-head">
        <span className="chart-panel-title">
          Watchlist
          <span
            className={`watch-feed-dot ${streamLive ? 'is-live' : ''}`}
            title={streamLive ? 'Live WebSocket quotes' : 'REST polling'}
            aria-label={streamLive ? 'Live WebSocket quotes' : 'REST polling'}
          />
        </span>
        <span className="chart-panel-actions">
          <button
            ref={addButtonRef}
            type="button"
            aria-label="Add symbol"
            aria-expanded={pickerOpen}
            aria-haspopup="dialog"
            onClick={() => setPickerOpen((value) => !value)}
          >
            <Plus size={16} />
          </button>
          <button type="button" aria-label="Close watchlist" onClick={onClose}>
            <X size={16} />
          </button>
        </span>
      </header>

      {error ? <p className="chart-panel-error">{error}</p> : null}

      <div className="watch-head-row" aria-hidden="true">
        <span>Symbol</span>
        <span>Last</span>
        <span>Chg</span>
        <span>Chg%</span>
      </div>

      <div ref={pickerRef}>
        {pickerOpen ? (
          <div className="watch-picker" role="dialog" aria-label="Add symbols to watchlist">
            <input
              className="watch-picker-search"
              type="search"
              placeholder="Search symbol…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              autoFocus
            />
            <div className="watch-pills" role="group" aria-label="Symbol category">
              {CATEGORIES.map((entry) => (
                <button
                  key={entry.value}
                  type="button"
                  className={category === entry.value ? 'is-active' : ''}
                  aria-pressed={category === entry.value}
                  onClick={() => setCategory(entry.value)}
                >
                  {entry.label}
                </button>
              ))}
            </div>
            <div className="watch-picker-list">
              {available.length ? (
                available.map((instrument) => {
                  const added = symbols.includes(instrument.symbol);
                  return (
                    <div className="watch-picker-row" key={instrument.symbol}>
                      <PairIcon symbol={instrument.symbol} size={18} />
                      <span className="watch-picker-info">
                        <span className="watch-picker-symbol">{instrument.symbol}</span>
                        <span className="watch-picker-desc">{instrument.description}</span>
                      </span>
                      {added ? (
                        <span
                          className="watch-picker-added"
                          aria-label={`${instrument.symbol} is in the watchlist`}
                        >
                          <Check size={13} />
                        </span>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Add ${instrument.symbol}`}
                          onClick={() => onSymbolsChange([...symbols, instrument.symbol])}
                        >
                          <Plus size={13} />
                        </button>
                      )}
                    </div>
                  );
                })
              ) : (
                <p className="chart-panel-empty">No symbols match.</p>
              )}
            </div>
          </div>
        ) : null}
      </div>

      <div className="watch-list">
        {loading && !quotes.length ? (
          <p className="chart-panel-empty">
            <Loader2 size={14} className="spin" /> Loading quotes…
          </p>
        ) : null}
        {!symbols.length ? <p className="chart-panel-empty">Your watchlist is empty.</p> : null}
        {symbols.map(renderQuote)}
      </div>

      <PairDetails
        symbol={activeSymbol}
        instruments={instruments}
        quote={quoteFor(activeSymbol)}
      />
    </aside>
  );
}

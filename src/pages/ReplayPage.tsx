import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pause,
  Play,
  Radio,
  RefreshCw,
  SkipBack,
  SkipForward,
  Zap,
} from 'lucide-react';
import { PriceChart } from '../components/PriceChart';
import { OrderTicket, type OrderDraft } from '../components/OrderTicket';
import { TradeBlotter } from '../components/TradeBlotter';
import { IndicatorControls } from '../components/IndicatorControls';
import { loadCandles, loadInstruments, loadQuotes } from '../lib/api';
import { DEFAULT_TIMEFRAMES, FALLBACK_INSTRUMENTS } from '../lib/markets';
import { conversionFactor } from '../lib/market';
import {
  startMarketStream,
  type StreamCandle,
  type StreamState,
  type StreamTick,
} from '../lib/stream';
import {
  formatDateShort,
  formatDateTime,
  formatMoney,
  formatPercent,
  formatPrice,
} from '../lib/format';
import { runSimulation } from '../trading/simulator';
import type {
  Candle,
  ChartLevel,
  ChartMarker,
  IndicatorSettings,
  Instrument,
  PaperOrder,
  Quote,
  SimulationEvent,
  SimulationConfig,
} from '../types';

const SPEEDS = [1, 2, 4, 8];
const CHART_WINDOW = 140;

const LIVE_INTERVALS: Record<string, number> = {
  M1: 20000,
  M5: 45000,
  M15: 90000,
  M30: 180000,
  H1: 300000,
  H4: 900000,
  D1: 1800000,
  W1: 3600000,
};

const HISTORY_SYNC_INTERVAL = 60000;

const DEFAULT_INDICATORS: IndicatorSettings = {
  sma: { enabled: false, period: 20, color: '#2f6fe0' },
  ema: { enabled: false, period: 50, color: '#c2751f' },
  bollinger: { enabled: false, period: 20, multiplier: 2 },
  vwap: { enabled: false },
  rsi: { enabled: false, period: 14 },
  macd: { enabled: false, fast: 12, slow: 26, signal: 9 },
  stochastic: { enabled: false, k: 14, d: 3 },
  atr: { enabled: false, period: 14 },
};

const SOURCE_LABELS: Record<string, string> = {
  public: 'Public preview',
  'public-fallback': 'Public fallback',
  meridian: 'Authenticated feed',
};

function replayStart(length: number): number {
  if (length <= 1) return 0;
  const tail = Math.min(80, Math.max(12, Math.round(length * 0.25)));
  return Math.max(0, length - 1 - tail);
}

function friendlyError(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : '';
  if (/cloudflare|origin web server|bad gateway|502|503|504/i.test(message)) {
    return 'The public market data feed is temporarily unavailable. Try again in a moment.';
  }
  if (/network|fetch|connect|timed out/i.test(message)) {
    return 'Could not reach the market data feed. Check your connection and try again.';
  }
  return message || 'Could not load market history.';
}

function mergeCandles(existing: Candle[], incoming: Candle[]): Candle[] {
  if (!existing.length) return incoming;
  const merged = new Map<number, Candle>();
  for (const candle of existing) merged.set(candle.time, candle);
  for (const candle of incoming) merged.set(candle.time, candle);
  return [...merged.values()].sort((a, b) => a.time - b.time);
}

function mergeStreamCandle(existing: Candle[], incoming: Candle): Candle[] {
  if (!existing.length) return [incoming];

  const last = existing[existing.length - 1];

  if (incoming.time > last.time) return [...existing, incoming];

  const index = existing.findIndex((candle) => candle.time === incoming.time);
  if (index < 0) return existing;

  const next = [...existing];
  next[index] = incoming;
  return next;
}

function upsertStreamQuote(existing: Quote[], tick: StreamTick): Quote[] {
  const quote: Quote = {
    symbol: tick.symbol,
    bid: tick.bid,
    ask: tick.ask,
    last: tick.last,
    volume: tick.volume,
    provider: 'Meridian',
    timestamp: tick.timestamp,
    timestamp_ms: tick.timestamp_ms,
    received_at: tick.received_at,
    change: null,
    change_percent: null,
  };

  const index = existing.findIndex((entry) => entry.symbol === tick.symbol);
  if (index < 0) return [...existing, quote];

  const next = [...existing];
  next[index] = { ...next[index], ...quote };
  return next;
}

type Mode = 'live' | 'backtest';

type ReplayPageProps = {
  initialSymbol?: string;
};

export function ReplayPage({ initialSymbol }: ReplayPageProps) {
  const [instruments, setInstruments] = useState<Instrument[]>(FALLBACK_INSTRUMENTS);
  const [timeframes, setTimeframes] = useState<string[]>(DEFAULT_TIMEFRAMES);
  const [symbol, setSymbol] = useState(initialSymbol ?? 'EURUSD');
  const [timeframe, setTimeframe] = useState('H1');
  const [mode, setMode] = useState<Mode>('backtest');
  const [candles, setCandles] = useState<Candle[]>([]);
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(2);
  const [hovered, setHovered] = useState<Candle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [source, setSource] = useState('public');
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [streamState, setStreamState] = useState<StreamState>('idle');
  const [orders, setOrders] = useState<PaperOrder[]>([]);
  const [events, setEvents] = useState<SimulationEvent[]>([]);
  const [indicators, setIndicators] = useState<IndicatorSettings>(DEFAULT_INDICATORS);
  const [initialCapital, setInitialCapital] = useState(10000);
  const [commissionPerLot, setCommissionPerLot] = useState(7);
  const [spreadPips, setSpreadPips] = useState(1.2);
  const [slippagePips, setSlippagePips] = useState(0.2);
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const candlesRef = useRef<Candle[]>([]);

  useEffect(() => {
    candlesRef.current = candles;
  }, [candles]);

  useEffect(() => {
    let alive = true;
    loadInstruments()
      .then((payload) => {
        if (!alive) return;
        if (payload.instruments.length) setInstruments(payload.instruments);
        if (payload.timeframes.length) setTimeframes(payload.timeframes);
      })
      .catch(() => {
        /* the curated fallback market list keeps the terminal usable */
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!pickerOpen) return undefined;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!pickerRef.current?.contains(event.target as Node)) setPickerOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPickerOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [pickerOpen]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    setPlaying(false);
    setHovered(null);
    setCandles([]);
    setOrders([]);
    setEvents([]);
    loadCandles(symbol, timeframe)
      .then((payload) => {
        if (!alive) return;
        if (!payload.candles.length) throw new Error('No historical candles returned');
        setCandles(payload.candles);
        setCursor(replayStart(payload.candles.length));
        setSource(payload.source);
        setFetchedAt(payload.fetchedAt);
      })
      .catch((cause) => {
        if (!alive) return;
        setError(friendlyError(cause));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [symbol, timeframe, reloadKey]);

  useEffect(() => {
    let alive = true;
    loadQuotes([symbol])
      .then((payload) => {
        if (alive) setQuotes(payload);
      })
      .catch(() => {
        if (alive) setQuotes([]);
      });
    return () => {
      alive = false;
    };
  }, [symbol]);

  useEffect(() => {
    if (mode !== 'live') {
      setStreamState('idle');
      return undefined;
    }

    const close = startMarketStream({
      symbol,
      timeframe,
      onCandle: (candle: StreamCandle) => {
        const next = mergeStreamCandle(candlesRef.current, {
          time: candle.time,
          open: candle.open,
          high: candle.high,
          low: candle.low,
          close: candle.close,
          volume: candle.volume,
        });
        if (next === candlesRef.current) return;
        candlesRef.current = next;
        setCandles(next);
        setCursor(next.length - 1);
      },
      onTick: (tick: StreamTick) => {
        setQuotes((current) => upsertStreamQuote(current, tick));
      },
      onState: setStreamState,
    });

    return () => close();
  }, [mode, symbol, timeframe]);

  useEffect(() => {
    if (mode !== 'live') return undefined;
    const streaming = streamState === 'live';
    const interval = streaming ? HISTORY_SYNC_INTERVAL : LIVE_INTERVALS[timeframe] ?? 60000;

    const timer = window.setInterval(() => {
      loadCandles(symbol, timeframe)
        .then((payload) => {
          if (!payload.candles.length) return;
          const merged = mergeCandles(candlesRef.current, payload.candles);
          candlesRef.current = merged;
          setCandles(merged);
          setCursor(merged.length - 1);
          setFetchedAt(payload.fetchedAt);
          setSource(payload.source);
        })
        .catch(() => {
          /* keep the last good feed on screen while the poll retries */
        });
    }, interval);

    return () => window.clearInterval(timer);
  }, [mode, streamState, symbol, timeframe]);

  useEffect(() => {
    if (mode === 'live') {
      loadQuotes([symbol])
        .then((payload) => setQuotes(payload))
        .catch(() => setQuotes([]));
    }
  }, [mode, symbol]);

  useEffect(() => {
    if (!candles.length) return;
    setCursor(mode === 'live' ? candles.length - 1 : replayStart(candles.length));
    setPlaying(false);
  }, [mode]);

  const instrument = useMemo(
    () =>
      instruments.find((entry) => entry.symbol === symbol) ??
      FALLBACK_INSTRUMENTS.find((entry) => entry.symbol === symbol) ??
      FALLBACK_INSTRUMENTS[0],
    [instruments, symbol],
  );

  const lastIndex = Math.max(0, candles.length - 1);
  const current = candles[cursor] ?? null;
  const legendCandle = hovered ?? current;
  const visibleCandles = useMemo(() => {
    if (!candles.length) return [];
    const start = Math.max(0, cursor - CHART_WINDOW + 1);
    return candles.slice(start, cursor + 1);
  }, [candles, cursor]);

  const conversion = useMemo(() => conversionFactor(symbol, quotes), [symbol, quotes]);

  const simulationConfig = useMemo<SimulationConfig>(
    () => ({
      symbol,
      pipSize: instrument.pipSize,
      contractSize: instrument.contractSize,
      conversion,
      commissionPerLot,
      spreadPips,
      slippagePips,
      initialCapital,
    }),
    [
      commissionPerLot,
      conversion,
      initialCapital,
      instrument.contractSize,
      instrument.pipSize,
      slippagePips,
      spreadPips,
      symbol,
    ],
  );

  const simulation = useMemo(
    () => runSimulation(candles, orders, events, simulationConfig, cursor),
    [candles, cursor, events, orders, simulationConfig],
  );

  const chartLevels = useMemo<ChartLevel[]>(() => {
    const levels: ChartLevel[] = [];

    for (const position of simulation.positions) {
      levels.push({
        id: `entry-${position.id}`,
        price: position.entry,
        color: position.side === 'long' ? '#149a6e' : '#e15d6f',
        title: `${position.side === 'long' ? 'Long' : 'Short'} entry`,
        style: 'solid',
      });
      if (position.sl !== null) {
        levels.push({
          id: `sl-${position.id}`,
          price: position.sl,
          color: '#e15d6f',
          title: 'Stop loss',
          style: 'dashed',
        });
      }
      if (position.tp !== null) {
        levels.push({
          id: `tp-${position.id}`,
          price: position.tp,
          color: '#149a6e',
          title: 'Take profit',
          style: 'dashed',
        });
      }
    }

    for (const order of simulation.orders) {
      if (order.status !== 'pending' && order.status !== 'working') continue;
      if (order.limitPrice !== null) {
        levels.push({
          id: `limit-${order.id}`,
          price: order.limitPrice,
          color: '#2f6fe0',
          title: `${order.side === 'long' ? 'Buy' : 'Sell'} limit`,
          style: 'dotted',
        });
      }
      if (order.stopPrice !== null) {
        levels.push({
          id: `stop-${order.id}`,
          price: order.stopPrice,
          color: '#c2751f',
          title: `${order.side === 'long' ? 'Buy' : 'Sell'} stop`,
          style: 'dotted',
        });
      }
    }

    return levels;
  }, [simulation.orders, simulation.positions]);

  const chartMarkers = useMemo<ChartMarker[]>(() => {
    const markers: ChartMarker[] = [];

    for (const position of simulation.positions) {
      markers.push({
        id: `open-${position.id}`,
        time: position.openedAt,
        position: position.side === 'long' ? 'belowBar' : 'aboveBar',
        shape: position.side === 'long' ? 'arrowUp' : 'arrowDown',
        color: position.side === 'long' ? '#149a6e' : '#e15d6f',
        text: `${position.side === 'long' ? 'B' : 'S'} ${formatPrice(position.entry, instrument.digits)}`,
      });
    }

    for (const trade of simulation.trades) {
      markers.push({
        id: `entry-${trade.id}`,
        time: trade.openedAt,
        position: trade.side === 'long' ? 'belowBar' : 'aboveBar',
        shape: trade.side === 'long' ? 'arrowUp' : 'arrowDown',
        color: trade.side === 'long' ? '#149a6e' : '#e15d6f',
        text: `${trade.side === 'long' ? 'B' : 'S'} ${formatPrice(trade.entry, instrument.digits)}`,
      });
      markers.push({
        id: `exit-${trade.id}`,
        time: trade.closedAt,
        position: trade.side === 'long' ? 'aboveBar' : 'belowBar',
        shape: 'circle',
        color: trade.pnl >= 0 ? '#149a6e' : '#e15d6f',
        text: `${formatMoney(trade.pnl)}`,
      });
    }

    return markers;
  }, [instrument.digits, simulation.positions, simulation.trades]);

  const delta = legendCandle
    ? ((legendCandle.close - legendCandle.open) / legendCandle.open) * 100
    : 0;
  const progress = lastIndex > 0 ? (cursor / lastIndex) * 100 : 0;
  const sourceLabel = SOURCE_LABELS[source] ?? source;
  const isLive = mode === 'live';
  const streaming = streamState === 'live';
  const status = isLive
    ? streaming
      ? 'Live · Streaming'
      : streamState === 'reconnecting' || streamState === 'connecting'
        ? 'Live · Reconnecting'
        : 'Live · Polling'
    : playing
      ? 'Replaying'
      : cursor >= lastIndex
        ? 'Latest bar'
        : 'Paused';
  const controlsDisabled = loading || Boolean(error) || !candles.length;
  const transportDisabled = controlsDisabled || isLive;

  const liveQuote = useMemo(
    () => quotes.find((quote) => quote.symbol === symbol) ?? null,
    [quotes, symbol],
  );

  const goToStart = useCallback(() => {
    setPlaying(false);
    setCursor(0);
  }, []);

  const jumpToLatest = useCallback(() => {
    setPlaying(false);
    setCursor(lastIndex);
  }, [lastIndex]);

  const stepBack = useCallback(() => {
    setPlaying(false);
    setCursor((value) => Math.max(0, value - 1));
  }, []);

  const stepForward = useCallback(() => {
    setPlaying(false);
    setCursor((value) => Math.min(lastIndex, value + 1));
  }, [lastIndex]);

  const togglePlayback = useCallback(() => {
    if (!candles.length || isLive) return;
    if (playing) {
      setPlaying(false);
      return;
    }
    if (cursor >= lastIndex) setCursor(0);
    setPlaying(true);
  }, [candles.length, cursor, isLive, lastIndex, playing]);

  useEffect(() => {
    if (!playing || isLive) return undefined;
    const timer = window.setInterval(
      () => setCursor((value) => Math.min(lastIndex, value + 1)),
      Math.max(100, 820 / speed),
    );
    return () => window.clearInterval(timer);
  }, [isLive, lastIndex, playing, speed]);

  useEffect(() => {
    if (playing && cursor >= lastIndex) setPlaying(false);
  }, [cursor, lastIndex, playing]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        target.closest('input, select, textarea, button, a, [contenteditable="true"]')
      ) {
        return;
      }
      if (event.code === 'Space') {
        event.preventDefault();
        togglePlayback();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        stepBack();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        stepForward();
      } else if (event.key === 'Home') {
        event.preventDefault();
        goToStart();
      } else if (event.key === 'End') {
        event.preventDefault();
        jumpToLatest();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goToStart, jumpToLatest, stepBack, stepForward, togglePlayback]);

  const sliderStyle = {
    background: `linear-gradient(90deg, #1b2417 0%, #1b2417 ${progress}%, #e7eae2 ${progress}%, #e7eae2 100%)`,
  } as CSSProperties;

  const dateLabel = current ? `${formatDateTime(current.time)} UTC` : '—';
  const fetchedLabel = fetchedAt
    ? new Date(fetchedAt).toLocaleTimeString('en-GB', { timeZone: 'UTC' })
    : null;

  const submitOrder = useCallback(
    (draft: OrderDraft) => {
      if (!current) return;
      const order: PaperOrder = {
        id: `ord-${current.time}-${draft.side}-${draft.type}-${Date.now()}`,
        symbol,
        side: draft.side,
        type: draft.type,
        qty: draft.qty,
        limitPrice: draft.limitPrice,
        stopPrice: draft.stopPrice,
        sl: draft.sl,
        tp: draft.tp,
        status: 'pending',
        triggered: false,
        createdAt: current.time,
        filledAt: null,
        fillPrice: null,
      };
      setOrders((entries) => [...entries, order]);
    },
    [current, symbol],
  );

  const closePosition = useCallback(
    (positionId: string) => {
      if (!current) return;
      setEvents((entries) => [
        ...entries,
        { id: `evt-${positionId}-${current.time}`, type: 'close', positionId, time: current.time },
      ]);
    },
    [current],
  );

  const cancelOrder = useCallback((orderId: string) => {
    setOrders((entries) =>
      entries.map((order) =>
        order.id === orderId ? { ...order, status: 'cancelled' as const } : order,
      ),
    );
  }, []);

  const modifyPosition = useCallback(
    (positionId: string, sl: number | null, tp: number | null) => {
      if (!current) return;
      setEvents((entries) => [
        ...entries,
        {
          id: `evt-mod-${positionId}-${current.time}`,
          type: 'modify',
          positionId,
          time: current.time,
          sl,
          tp,
        },
      ]);
    },
    [current],
  );

  return (
    <div className="terminal-page">
      <header className="site-header terminal-header">
        <div className="terminal-header-inner">
          <div className="terminal-header-left">
            <a className="brand" href="#/" aria-label="NoizLabs home">
              <span className="brand-mark">
                <Zap size={16} strokeWidth={2.6} />
              </span>
              <span className="brand-name">
                Noiz<span>Labs</span>
              </span>
            </a>
            <span className="header-rule" />
            <span className="page-label">Trading terminal</span>
          </div>
          <div className="terminal-header-right">
            <span className={`feed-pill ${error ? 'is-offline' : ''}`}>
              <span className="feed-dot" />
              {error ? 'Feed interrupted' : 'Meridian FX'}
            </span>
            <a className="text-link" href="#/">
              <ArrowLeft size={14} />
              Home
            </a>
          </div>
        </div>
      </header>

      <main className="terminal-main">
        <section className="terminal-card" aria-label="Market trading terminal">
          <div className="terminal-toolbar">
            <div className="market-picker" ref={pickerRef}>
              <button
                type="button"
                className="market-trigger"
                onClick={() => setPickerOpen((open) => !open)}
                aria-haspopup="listbox"
                aria-expanded={pickerOpen}
              >
                <span className="market-monogram">
                  {symbol.slice(0, symbol.startsWith('XAU') || symbol.startsWith('XAG') ? 3 : 2)}
                </span>
                <span className="market-trigger-copy">
                  <strong>{symbol}</strong>
                  <small>{instrument.description}</small>
                </span>
                <ChevronDown
                  size={15}
                  className={`chevron ${pickerOpen ? 'is-open' : ''}`}
                />
              </button>
              {pickerOpen ? (
                <div className="market-menu" role="listbox" aria-label="Choose a market">
                  <div className="market-menu-head">
                    <span>Markets</span>
                    <span>{instruments.length}</span>
                  </div>
                  <div className="market-menu-list">
                    {instruments.map((entry) => (
                      <button
                        type="button"
                        role="option"
                        aria-selected={entry.symbol === symbol}
                        key={entry.symbol}
                        className={`market-option ${entry.symbol === symbol ? 'is-selected' : ''}`}
                        onClick={() => {
                          setSymbol(entry.symbol);
                          setPickerOpen(false);
                        }}
                      >
                        <span>
                          <strong>{entry.symbol}</strong>
                          <small>{entry.description}</small>
                        </span>
                        {entry.symbol === symbol ? <Check size={15} /> : null}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="timeframe-group" role="group" aria-label="Chart timeframe">
              {timeframes.map((entry) => (
                <button
                  type="button"
                  key={entry}
                  className={entry === timeframe ? 'is-active' : ''}
                  aria-pressed={entry === timeframe}
                  onClick={() => setTimeframe(entry)}
                >
                  {entry}
                </button>
              ))}
            </div>

            <IndicatorControls settings={indicators} onChange={setIndicators} />

            <div className="terminal-toolbar-right">
              <div className="mode-switch" role="group" aria-label="Terminal mode">
                <button
                  type="button"
                  className={isLive ? 'is-active' : ''}
                  aria-pressed={isLive}
                  onClick={() => setMode('live')}
                >
                  <Radio size={13} />
                  Live
                </button>
                <button
                  type="button"
                  className={!isLive ? 'is-active' : ''}
                  aria-pressed={!isLive}
                  onClick={() => setMode('backtest')}
                >
                  Backtest
                </button>
              </div>
              <span className="source-pill">{sourceLabel}</span>
              <button
                type="button"
                className="icon-button"
                title="Reload candles"
                aria-label="Reload candles"
                onClick={() => setReloadKey((value) => value + 1)}
                disabled={loading}
              >
                <RefreshCw size={15} className={loading ? 'spin' : ''} />
              </button>
            </div>
          </div>

          <div className="terminal-body">
            <div className="chart-column">
              <div className="chart-stage">
                {!loading && !error && legendCandle ? (
                  <div className="chart-legend" aria-live="polite">
                    <div className="legend-title">
                      <strong>{symbol}</strong>
                      <span>{timeframe}</span>
                      <span className="legend-sep">/</span>
                      <span className="legend-date">
                        {formatDateTime(legendCandle.time)} UTC
                      </span>
                      {liveQuote ? (
                        <>
                          <span className="legend-sep">/</span>
                          <span className="legend-live">
                            bid {formatPrice(liveQuote.bid, instrument.digits)}
                          </span>
                        </>
                      ) : null}
                    </div>
                    <div className="legend-values">
                      <span>
                        O <b>{formatPrice(legendCandle.open, instrument.digits)}</b>
                      </span>
                      <span>
                        H <b>{formatPrice(legendCandle.high, instrument.digits)}</b>
                      </span>
                      <span>
                        L <b>{formatPrice(legendCandle.low, instrument.digits)}</b>
                      </span>
                      <span>
                        C <b>{formatPrice(legendCandle.close, instrument.digits)}</b>
                      </span>
                      <span className={`legend-change ${delta >= 0 ? 'is-up' : 'is-down'}`}>
                        {formatPercent(delta)}
                      </span>
                    </div>
                  </div>
                ) : null}

                {!loading && !error ? (
                  <span className={`chart-status ${playing || isLive ? 'is-playing' : ''}`}>
                    <span className="chart-status-dot" />
                    {status}
                  </span>
                ) : null}

                {loading ? (
                  <div className="chart-loading">
                    <div className="loading-chart-art" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                      <span />
                      <span />
                      <span />
                      <span />
                    </div>
                    <div className="loading-copy">
                      <Loader2 size={16} className="spin" />
                      <span>
                        Loading {symbol} · {timeframe}
                      </span>
                    </div>
                  </div>
                ) : null}

                {!loading && error ? (
                  <div className="chart-error">
                    <span className="error-icon">
                      <AlertCircle size={20} />
                    </span>
                    <h2>Chart unavailable</h2>
                    <p>{error}</p>
                    <button
                      type="button"
                      className="button button-dark button-small"
                      onClick={() => setReloadKey((value) => value + 1)}
                    >
                      <RefreshCw size={14} />
                      Try again
                    </button>
                  </div>
                ) : null}

                {!loading && !error && current ? (
                  <PriceChart
                    candles={visibleCandles}
                    digits={instrument.digits}
                    symbol={symbol}
                    timeframe={timeframe}
                    fitKey={`${symbol}:${timeframe}:${cursor}`}
                    indicators={indicators}
                    levels={chartLevels}
                    markers={chartMarkers}
                    onHoverCandle={setHovered}
                  />
                ) : null}
              </div>

              <div className={`replay-bar ${controlsDisabled ? 'is-disabled' : ''}`}>
                <div className="transport">
                  <button
                    type="button"
                    className="transport-button"
                    title="Jump to first bar"
                    aria-label="Jump to first bar"
                    onClick={goToStart}
                    disabled={transportDisabled || cursor === 0}
                  >
                    <SkipBack size={15} />
                  </button>
                  <button
                    type="button"
                    className="transport-button"
                    title="Previous bar"
                    aria-label="Previous bar"
                    onClick={stepBack}
                    disabled={transportDisabled || cursor === 0}
                  >
                    <ChevronLeft size={17} />
                  </button>
                  <button
                    type="button"
                    className={`play-button ${playing ? 'is-playing' : ''}`}
                    title={playing ? 'Pause replay' : 'Play replay'}
                    aria-label={playing ? 'Pause replay' : 'Play replay'}
                    onClick={togglePlayback}
                    disabled={controlsDisabled || isLive}
                  >
                    {playing ? (
                      <Pause size={17} fill="currentColor" />
                    ) : (
                      <Play size={17} fill="currentColor" />
                    )}
                  </button>
                  <button
                    type="button"
                    className="transport-button"
                    title="Next bar"
                    aria-label="Next bar"
                    onClick={stepForward}
                    disabled={transportDisabled || cursor >= lastIndex}
                  >
                    <ChevronRight size={17} />
                  </button>
                  <button
                    type="button"
                    className="transport-button"
                    title="Jump to latest bar"
                    aria-label="Jump to latest bar"
                    onClick={jumpToLatest}
                    disabled={transportDisabled || cursor >= lastIndex}
                  >
                    <SkipForward size={15} />
                  </button>
                </div>

                <div className="scrubber">
                  <div className="scrubber-head">
                    <span className="scrubber-date">{dateLabel}</span>
                    <span className="scrubber-count">
                      {candles.length ? `${cursor + 1} / ${candles.length} bars` : '— bars'}
                    </span>
                  </div>
                  <input
                    type="range"
                    className="replay-range"
                    min={0}
                    max={lastIndex || 0}
                    step={1}
                    value={cursor}
                    style={sliderStyle}
                    aria-label="Replay position"
                    disabled={controlsDisabled || isLive}
                    onPointerDown={() => setPlaying(false)}
                    onChange={(event) => setCursor(Number(event.target.value))}
                  />
                  <div className="scrubber-ends">
                    <span>{candles[0] ? formatDateShort(candles[0].time) : '—'}</span>
                    <span>{candles[lastIndex] ? formatDateShort(candles[lastIndex].time) : '—'}</span>
                  </div>
                </div>

                <div className="replay-options">
                  <button
                    type="button"
                    className="latest-button"
                    onClick={jumpToLatest}
                    disabled={transportDisabled || cursor >= lastIndex}
                  >
                    Latest
                  </button>
                  <div className="speed-group" role="group" aria-label="Replay speed">
                    {SPEEDS.map((entry) => (
                      <button
                        type="button"
                        key={entry}
                        className={speed === entry ? 'is-active' : ''}
                        aria-pressed={speed === entry}
                        onClick={() => setSpeed(entry)}
                      >
                        {entry}×
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <aside className="trade-panel" aria-label="Trading panel">
              <OrderTicket
                symbol={symbol}
                digits={instrument.digits}
                pipSize={instrument.pipSize}
                contractSize={instrument.contractSize}
                conversion={conversion}
                price={current?.close ?? 0}
                initialCapital={initialCapital}
                disabled={controlsDisabled}
                onSubmit={submitOrder}
              />

              <TradeBlotter
                state={simulation}
                digits={instrument.digits}
                pipSize={instrument.pipSize}
                initialCapital={initialCapital}
                onClosePosition={closePosition}
                onCancelOrder={cancelOrder}
                onModifyPosition={modifyPosition}
              />

              <section className="panel execution-panel" aria-label="Execution assumptions">
                <header className="panel-head">
                  <h2>Execution</h2>
                </header>
                <div className="field-row">
                  <label className="field">
                    <span>Capital</span>
                    <input
                      type="number"
                      min="100"
                      step="100"
                      value={initialCapital}
                      onChange={(event) => setInitialCapital(Number(event.target.value) || 0)}
                    />
                  </label>
                  <label className="field">
                    <span>Commission / lot</span>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      value={commissionPerLot}
                      onChange={(event) => setCommissionPerLot(Number(event.target.value) || 0)}
                    />
                  </label>
                </div>
                <div className="field-row">
                  <label className="field">
                    <span>Spread (pips)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={spreadPips}
                      onChange={(event) => setSpreadPips(Number(event.target.value) || 0)}
                    />
                  </label>
                  <label className="field">
                    <span>Slippage (pips)</span>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={slippagePips}
                      onChange={(event) => setSlippagePips(Number(event.target.value) || 0)}
                    />
                  </label>
                </div>
              </section>
            </aside>
          </div>
        </section>

        <div className="terminal-meta">
          <div className="terminal-meta-left">
            <span>{candles.length ? `${candles.length} historical bars` : 'Waiting for candles'}</span>
            {fetchedLabel ? (
              <>
                <span className="meta-dot">·</span>
                <span>Loaded {fetchedLabel} UTC</span>
              </>
            ) : null}
            <span className="meta-dot">·</span>
            <span className="keyboard-hint">
              <kbd>Space</kbd> play <kbd>←</kbd> <kbd>→</kbd> step
            </span>
          </div>
          <div className="terminal-meta-right">
            <span>
              Data by{' '}
              <a href="https://meridianfxdata.site" target="_blank" rel="noreferrer">
                Meridian FX
              </a>
            </span>
            <span className="meta-dot">·</span>
            <span>
              Charts by{' '}
              <a href="https://www.tradingview.com/lightweight-charts/" target="_blank" rel="noreferrer">
                TradingView Lightweight Charts™
              </a>
            </span>
          </div>
        </div>
      </main>
    </div>
  );
}

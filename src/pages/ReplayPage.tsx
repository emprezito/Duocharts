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
  RefreshCw,
  SkipBack,
  SkipForward,
  Zap,
} from 'lucide-react';
import { PriceChart } from '../components/PriceChart';
import { loadCandles, loadInstruments } from '../lib/api';
import { DEFAULT_TIMEFRAMES, FALLBACK_INSTRUMENTS } from '../lib/markets';
import {
  formatDateShort,
  formatDateTime,
  formatPercent,
  formatPrice,
} from '../lib/format';
import type { Candle, Instrument } from '../types';

const SPEEDS = [1, 2, 4, 8];
const CHART_WINDOW = 140;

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

type ReplayPageProps = {
  initialSymbol?: string;
};

export function ReplayPage({ initialSymbol }: ReplayPageProps) {
  const [instruments, setInstruments] = useState<Instrument[]>(FALLBACK_INSTRUMENTS);
  const [timeframes, setTimeframes] = useState<string[]>(DEFAULT_TIMEFRAMES);
  const [symbol, setSymbol] = useState(initialSymbol ?? 'EURUSD');
  const [timeframe, setTimeframe] = useState('H1');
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
  const pickerRef = useRef<HTMLDivElement | null>(null);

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

  const delta = legendCandle
    ? ((legendCandle.close - legendCandle.open) / legendCandle.open) * 100
    : 0;
  const progress = lastIndex > 0 ? (cursor / lastIndex) * 100 : 0;
  const sourceLabel = SOURCE_LABELS[source] ?? source;
  const status = playing ? 'Replaying' : cursor >= lastIndex ? 'Latest bar' : 'Paused';
  const controlsDisabled = loading || Boolean(error) || !candles.length;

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
    if (!candles.length) return;
    if (playing) {
      setPlaying(false);
      return;
    }
    if (cursor >= lastIndex) setCursor(0);
    setPlaying(true);
  }, [candles.length, cursor, lastIndex, playing]);

  useEffect(() => {
    if (!playing) return undefined;
    const timer = window.setInterval(
      () => setCursor((value) => Math.min(lastIndex, value + 1)),
      Math.max(100, 820 / speed),
    );
    return () => window.clearInterval(timer);
  }, [lastIndex, playing, speed]);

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
            <span className="page-label">Replay terminal</span>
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
        <section className="terminal-card" aria-label="Market replay terminal">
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

            <div className="terminal-toolbar-right">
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
              <span className={`chart-status ${playing ? 'is-playing' : ''}`}>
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
                disabled={controlsDisabled || cursor === 0}
              >
                <SkipBack size={15} />
              </button>
              <button
                type="button"
                className="transport-button"
                title="Previous bar"
                aria-label="Previous bar"
                onClick={stepBack}
                disabled={controlsDisabled || cursor === 0}
              >
                <ChevronLeft size={17} />
              </button>
              <button
                type="button"
                className={`play-button ${playing ? 'is-playing' : ''}`}
                title={playing ? 'Pause replay' : 'Play replay'}
                aria-label={playing ? 'Pause replay' : 'Play replay'}
                onClick={togglePlayback}
                disabled={controlsDisabled}
              >
                {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
              </button>
              <button
                type="button"
                className="transport-button"
                title="Next bar"
                aria-label="Next bar"
                onClick={stepForward}
                disabled={controlsDisabled || cursor >= lastIndex}
              >
                <ChevronRight size={17} />
              </button>
              <button
                type="button"
                className="transport-button"
                title="Jump to latest bar"
                aria-label="Jump to latest bar"
                onClick={jumpToLatest}
                disabled={controlsDisabled || cursor >= lastIndex}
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
                disabled={controlsDisabled}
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
                disabled={controlsDisabled || cursor >= lastIndex}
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

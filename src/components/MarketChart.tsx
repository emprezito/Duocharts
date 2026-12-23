import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmClock,
  AlertCircle,
  CalendarDays,
  Code2,
  Gauge,
  List,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { AdvancedChart } from '../tradingview/AdvancedChart';
import { AlertsPanel } from './AlertsPanel';
import { CalendarPanel } from './CalendarPanel';
import { ScriptsPanel } from './ScriptsPanel';
import { WatchlistPanel } from './WatchlistPanel';
import { BiasPanel } from './BiasPanel';
import { loadCandles, loadFullHistory, loadQuotes } from '../lib/api';
import { FALLBACK_INSTRUMENTS } from '../lib/markets';
import { startMarketStream, type StreamCandle, type StreamTick } from '../lib/stream';
import { readWatchlist, writeWatchlist } from '../lib/watchlist';
import type { UserScript } from '../lib/scripts';
import type { Candle, Instrument } from '../types';

const HISTORY_SYNC_INTERVAL = 30000;
const REPLAY_INTERVAL_MS = 400;

type ChartPanel = 'watchlist' | 'alerts' | 'calendar' | 'scripts' | 'bias';

export type MarketChartProps = {
  symbol: string;
  timeframe: string;
  instruments: Instrument[];
  scripts: UserScript[];
  active: boolean;
  onSymbolChange: (symbol: string) => void;
  onTimeframeChange: (timeframe: string) => void;
  onScriptsChange: (scripts: UserScript[]) => void;
};

function mergeCandles(existing: Candle[], incoming: Candle[]): Candle[] {
  if (!existing.length) return incoming;
  const merged = new Map<number, Candle>();
  for (const candle of existing) merged.set(candle.time, candle);

  let changed = false;
  for (const candle of incoming) {
    const current = merged.get(candle.time);
    if (
      !current ||
      current.open !== candle.open ||
      current.high !== candle.high ||
      current.low !== candle.low ||
      current.close !== candle.close ||
      current.volume !== candle.volume
    ) {
      merged.set(candle.time, candle);
      changed = true;
    }
  }

  if (!changed && merged.size === existing.length) return existing;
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

function indexForTime(candles: Candle[], time: number): number {
  let low = 0;
  let high = candles.length - 1;
  let best = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (candles[mid].time <= time) {
      best = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return best;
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

export function MarketChart({
  symbol,
  timeframe,
  instruments,
  scripts,
  active,
  onSymbolChange,
  onTimeframeChange,
  onScriptsChange,
}: MarketChartProps) {
  const [candles, setCandles] = useState<Candle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [panel, setPanel] = useState<ChartPanel | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [replayMode, setReplayMode] = useState(false);
  const [cursor, setCursor] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [watchlist, setWatchlist] = useState<string[] | null>(() => readWatchlist());
  const [streamTicks, setStreamTicks] = useState<Record<string, StreamTick>>({});
  const [streamLive, setStreamLive] = useState(false);
  const candlesRef = useRef<Candle[]>([]);
  const pendingTicksRef = useRef<Record<string, StreamTick>>({});
  const flushTimerRef = useRef<number | null>(null);
  const panelRef = useRef<ChartPanel | null>(null);
  const liveRef = useRef(true);
  const lastGoodTimeframeRef = useRef(timeframe);
  const callbacksRef = useRef({ onSymbolChange, onTimeframeChange });

  const watchSymbols = useMemo(() => watchlist ?? [], [watchlist]);
  const watchSymbolsKey = watchSymbols.join(',');

  useEffect(() => {
    panelRef.current = panel;
  }, [panel]);

  useEffect(() => {
    liveRef.current = cursor === null;
  }, [cursor]);

  useEffect(
    () => () => {
      if (flushTimerRef.current !== null) window.clearTimeout(flushTimerRef.current);
    },
    [],
  );

  const updateWatchlist = useCallback((next: string[]) => {
    writeWatchlist(next);
    setWatchlist(next);
  }, []);

  const lastIndex = Math.max(0, candles.length - 1);
  const chartCursor = cursor === null ? lastIndex : Math.min(cursor, lastIndex);

  useEffect(() => {
    candlesRef.current = candles;
  }, [candles]);

  useEffect(() => {
    callbacksRef.current = { onSymbolChange, onTimeframeChange };
  }, [onSymbolChange, onTimeframeChange]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(''), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const loadKey = `${symbol}|${timeframe}|${reloadKey}`;
  const loadedKeyRef = useRef('');
  const requestRef = useRef(0);

  useEffect(() => {
    if (!active || loadedKeyRef.current === loadKey) return;

    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    loadedKeyRef.current = loadKey;
    setLoading(true);
    setError('');
    setCandles([]);
    setSelecting(false);
    setReplayMode(false);
    setPlaying(false);
    setCursor(null);
    loadFullHistory(symbol, timeframe)
      .then((payload) => {
        if (requestRef.current !== requestId) return;
        if (!payload.candles.length) throw new Error('No historical candles returned');
        lastGoodTimeframeRef.current = timeframe;
        setCandles(payload.candles);
      })
      .catch((cause) => {
        if (requestRef.current !== requestId) return;
        if (timeframe !== lastGoodTimeframeRef.current) {
          setNotice(
            `${timeframe} is not available from Meridian - showing ${lastGoodTimeframeRef.current}`,
          );
          callbacksRef.current.onTimeframeChange(lastGoodTimeframeRef.current);
          return;
        }
        setError(friendlyError(cause));
      })
      .finally(() => {
        if (requestRef.current === requestId) setLoading(false);
      });
  }, [active, loadKey, symbol, timeframe]);

  const scheduleTickFlush = useCallback(() => {
    if (flushTimerRef.current !== null) return;
    flushTimerRef.current = window.setTimeout(() => {
      flushTimerRef.current = null;
      const pending = pendingTicksRef.current;
      pendingTicksRef.current = {};
      if (!Object.keys(pending).length) return;

      if (panelRef.current === 'watchlist') {
        setStreamTicks((current) => ({ ...current, ...pending }));
      }

      const mainTick = pending[symbol];
      if (!mainTick || !liveRef.current) return;
      const price =
        mainTick.last > 0
          ? mainTick.last
          : mainTick.bid && mainTick.ask
            ? (mainTick.bid + mainTick.ask) / 2
            : mainTick.bid || mainTick.ask;
      if (!price) return;

      const current = candlesRef.current;
      if (!current.length) return;
      const last = current[current.length - 1];
      const next = {
        ...last,
        close: price,
        high: Math.max(last.high, price),
        low: Math.min(last.low, price),
      };
      if (next.close === last.close && next.high === last.high && next.low === last.low) return;
      const updated = [...current];
      updated[updated.length - 1] = next;
      candlesRef.current = updated;
      setCandles(updated);
    }, 50);
  }, [symbol]);

  useEffect(() => {
    if (!active) return undefined;
    const close = startMarketStream({
      symbol,
      timeframe,
      quoteSymbols: watchSymbolsKey ? watchSymbolsKey.split(',') : [],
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
      },
      onTick: (tick: StreamTick) => {
        pendingTicksRef.current[tick.symbol] = tick;
        scheduleTickFlush();
      },
      onState: (state) => {
        setStreamLive(state === 'live');
      },
    });
    return () => close();
  }, [active, scheduleTickFlush, symbol, timeframe, watchSymbolsKey]);

  useEffect(() => {
    if (!active) return undefined;
    const timer = window.setInterval(() => {
      loadCandles(symbol, timeframe)
        .then((payload) => {
          if (!payload.candles.length) return;
          const merged = mergeCandles(candlesRef.current, payload.candles);
          if (merged === candlesRef.current) return;
          candlesRef.current = merged;
          setCandles(merged);
        })
        .catch(() => {
          /* keep the last good feed while the poll retries */
        });
    }, HISTORY_SYNC_INTERVAL);
    return () => window.clearInterval(timer);
  }, [active, symbol, timeframe]);

  useEffect(() => {
    if (!playing) return undefined;
    const timer = window.setInterval(() => {
      setCursor((value) => {
        const last = Math.max(0, candlesRef.current.length - 1);
        return Math.min(last, (value ?? last) + 1);
      });
    }, REPLAY_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [playing]);

  useEffect(() => {
    if (playing && chartCursor >= lastIndex) setPlaying(false);
  }, [chartCursor, lastIndex, playing]);

  const togglePanel = useCallback((next: ChartPanel) => {
    setPanel((current) => (current === next ? null : next));
  }, []);

  const toggleReplay = useCallback(() => {
    if (replayMode) {
      setPlaying(false);
      setReplayMode(false);
      setCursor(null);
      return;
    }
    setSelecting((value) => !value);
  }, [replayMode]);

  const handleReplayStart = useCallback((time: number) => {
    const index = indexForTime(candlesRef.current, time);
    if (index < 0) return;
    setSelecting(false);
    setReplayMode(true);
    setCursor(index);
    setPlaying(true);
  }, []);

  useEffect(() => {
    if (!active) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        target.closest('input, select, textarea, button, a, [contenteditable="true"]')
      ) {
        return;
      }
      if (!replayMode) return;
      if (event.code === 'Space') {
        event.preventDefault();
        setPlaying((value) => !value);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setPlaying(false);
        setCursor(Math.max(0, chartCursor - 1));
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        setPlaying(false);
        setCursor(Math.min(lastIndex, chartCursor + 1));
      } else if (event.key === 'Home') {
        event.preventDefault();
        setPlaying(false);
        setCursor(0);
      } else if (event.key === 'End') {
        event.preventDefault();
        setPlaying(false);
        setReplayMode(false);
        setCursor(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active, chartCursor, lastIndex, replayMode]);

  const instrument =
    instruments.find((entry) => entry.symbol === symbol) ??
    FALLBACK_INSTRUMENTS.find((entry) => entry.symbol === symbol) ??
    FALLBACK_INSTRUMENTS[0];

  const loadChartCandles = useCallback(
    (chartSymbol: string, chartTimeframe: string) =>
      loadCandles(chartSymbol, chartTimeframe).then((payload) => payload.candles),
    [],
  );

  return (
    <div className="chart-stage">
      <div className="chart-stage-main">
        {notice ? <span className="chart-notice">{notice}</span> : null}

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

      {!loading && !error && candles.length ? (
          <AdvancedChart
            candles={candles}
            cursor={chartCursor}
            digits={instrument.digits}
            symbol={symbol}
            description={instrument.description}
            instruments={instruments}
            scripts={scripts}
          loadCandles={loadChartCandles}
          loadQuotes={loadQuotes}
          onSymbolChange={onSymbolChange}
            onTimeframeChange={onTimeframeChange}
            replayActive={replayMode}
            replaySelecting={selecting}
            onReplayToggle={toggleReplay}
            onReplayStart={handleReplayStart}
            timeframe={timeframe}
          />
        ) : null}
        <span className="chart-watermark" aria-hidden="true">
          DuoChartts
        </span>
      </div>

      {panel === 'watchlist' ? (
        <WatchlistPanel
          instruments={instruments}
          activeSymbol={symbol}
          symbols={watchSymbols}
          onSymbolsChange={updateWatchlist}
          ticks={streamTicks}
          streamLive={streamLive}
          onSelectSymbol={onSymbolChange}
          onClose={() => setPanel(null)}
        />
      ) : null}
      {panel === 'alerts' ? (
        <AlertsPanel
          symbol={symbol}
          digits={instrument.digits}
          price={candles[chartCursor]?.close ?? 0}
          instruments={instruments}
          onClose={() => setPanel(null)}
        />
      ) : null}
      {panel === 'calendar' ? <CalendarPanel onClose={() => setPanel(null)} /> : null}
      {panel === 'bias' ? (
        <BiasPanel
          instruments={instruments}
          activeSymbol={symbol}
          onSelectSymbol={onSymbolChange}
          onClose={() => setPanel(null)}
        />
      ) : null}
      {panel === 'scripts' ? (
        <ScriptsPanel
          scripts={scripts}
          onChange={onScriptsChange}
          onClose={() => setPanel(null)}
        />
      ) : null}

      <div className="chart-side-tools" role="toolbar" aria-label="Chart tools">
        <button
          type="button"
          aria-label="Watchlist"
          title="Watchlist"
          className={panel === 'watchlist' ? 'is-active' : ''}
          onClick={() => togglePanel('watchlist')}
        >
          <List size={26} />
        </button>
        <button
          type="button"
          aria-label="Price alerts"
          title="Price alerts"
          className={panel === 'alerts' ? 'is-active' : ''}
          onClick={() => togglePanel('alerts')}
        >
          <AlarmClock size={26} />
        </button>
        <button
          type="button"
          aria-label="Economic calendar"
          title="Economic calendar"
          className={panel === 'calendar' ? 'is-active' : ''}
          onClick={() => togglePanel('calendar')}
        >
          <CalendarDays size={26} />
        </button>
        <button
          type="button"
          aria-label="Scripts"
          title="Custom indicator scripts"
          className={panel === 'scripts' ? 'is-active' : ''}
          onClick={() => togglePanel('scripts')}
        >
          <Code2 size={26} />
        </button>
        <button
          type="button"
          aria-label="Bias scanner"
          title="Bias scanner"
          className={panel === 'bias' ? 'is-active' : ''}
          onClick={() => togglePanel('bias')}
        >
          <Gauge size={26} />
        </button>
      </div>
    </div>
  );
}




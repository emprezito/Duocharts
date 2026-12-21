import { useEffect, useRef, useState } from 'react';
import type { Candle, ChartLevel, ChartMarker, Instrument, Quote } from '../types';
import {
  ReplayDatafeed,
  resolutionForTimeframe,
  timeframeForResolution,
  type ReplaySnapshot,
} from './datafeed';
import { loadAdvancedCharts } from './library';
import { compileScript, type UserScript } from '../lib/scripts';
import type {
  CrossHairMovedEventParams,
  EntityId,
  IChartWidgetApi,
  IChartingLibraryWidget,
  ISubscription,
  LibrarySymbolInfo,
  ResolutionString,
} from './types';

export type AdvancedChartProps = {
  candles: Candle[];
  cursor: number;
  digits: number;
  symbol: string;
  description: string;
  instruments: Instrument[];
  scripts: UserScript[];
  timeframe: string;
  loadCandles?: (symbol: string, timeframe: string) => Promise<Candle[]>;
  loadQuotes?: (symbols: string[]) => Promise<Quote[]>;
  onSymbolChange?: (symbol: string) => void;
  onTimeframeChange?: (timeframe: string) => void;
  replayActive?: boolean;
  replaySelecting?: boolean;
  onReplayToggle?: () => void;
  onReplayStart?: (time: number) => void;
  levels?: ChartLevel[];
  markers?: ChartMarker[];
};

const REWIND_ICON =
  '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 19 2 12 11 5 11 19"></polygon><polygon points="22 19 13 12 22 5 22 19"></polygon></svg>';

const DAY_SECONDS = 86400;
const RELOAD_DEBOUNCE_MS = 250;
const MAX_PUSH_STEPS = 5;

function findCandleAtTime(candles: Candle[], time: number): Candle | null {
  const day = Math.floor(time / DAY_SECONDS);
  let low = 0;
  let high = candles.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const candle = candles[mid];
    if (candle.time === time || Math.floor(candle.time / DAY_SECONDS) === day) return candle;
    if (candle.time < time) low = mid + 1;
    else high = mid - 1;
  }
  return null;
}

const WIDGET_OVERRIDES: Record<string, unknown> = {
  'paneProperties.background': '#ffffff',
  'paneProperties.backgroundType': 'solid',
  'paneProperties.vertGridProperties.color': '#eff1eb',
  'paneProperties.horzGridProperties.color': '#eff1eb',
  'scalesProperties.textColor': '#818b7f',
  'scalesProperties.lineColor': '#e5e8e0',
  'mainSeriesProperties.candleStyle.upColor': '#149a6e',
  'mainSeriesProperties.candleStyle.downColor': '#e15d6f',
  'mainSeriesProperties.candleStyle.borderUpColor': '#149a6e',
  'mainSeriesProperties.candleStyle.borderDownColor': '#e15d6f',
  'mainSeriesProperties.candleStyle.wickUpColor': '#149a6e',
  'mainSeriesProperties.candleStyle.wickDownColor': '#e15d6f',
};

export function AdvancedChart({
  candles,
  cursor,
  digits,
  symbol,
  description,
  instruments,
  scripts,
  timeframe,
  loadCandles,
  loadQuotes,
  onSymbolChange,
  onTimeframeChange,
  replayActive = false,
  replaySelecting = false,
  onReplayToggle,
  onReplayStart,
  levels = [],
  markers = [],
}: AdvancedChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetRef = useRef<IChartingLibraryWidget | null>(null);
  const replayToggleRef = useRef(onReplayToggle);
  const replayStartRef = useRef(onReplayStart);
  const selectingRef = useRef(replaySelecting);
  const crosshairTimeRef = useRef<number | null>(null);
  const chartRef = useRef<IChartWidgetApi | null>(null);
  const feedRef = useRef<ReplayDatafeed | null>(null);
  const levelIdsRef = useRef<EntityId[]>([]);
  const markerIdsRef = useRef<EntityId[]>([]);
  const previousCursorRef = useRef(cursor);
  const reloadTimerRef = useRef<number | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [chartGeneration, setChartGeneration] = useState(0);
  const [unavailable, setUnavailable] = useState(false);

  const snapshotRef = useRef<ReplaySnapshot>({
    symbol,
    description,
    digits,
    instruments,
    candles,
    cursor,
  });
  const syncRef = useRef({ symbol, timeframe, onSymbolChange, onTimeframeChange });

  useEffect(() => {
    replayToggleRef.current = onReplayToggle;
    replayStartRef.current = onReplayStart;
    selectingRef.current = replaySelecting;
  }, [onReplayStart, onReplayToggle, replaySelecting]);

  useEffect(() => {
    snapshotRef.current = { symbol, description, digits, instruments, candles, cursor };
    syncRef.current = { symbol, timeframe, onSymbolChange, onTimeframeChange };
  }, [
    candles,
    cursor,
    description,
    digits,
    instruments,
    onSymbolChange,
    onTimeframeChange,
    symbol,
    timeframe,
  ]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    let cancelled = false;
    let widget: IChartingLibraryWidget | null = null;
    let symbolSubscription: ISubscription<(symbol: LibrarySymbolInfo) => void> | null = null;
    let symbolHandler: ((symbol: LibrarySymbolInfo) => void) | null = null;
    let intervalSubscription: ISubscription<(interval: ResolutionString) => void> | null = null;
    let intervalHandler: ((interval: ResolutionString) => void) | null = null;
    const extraCleanups: (() => void)[] = [];

    loadAdvancedCharts()
      .then((library) => {
        if (cancelled) return;
        if (!library) {
          setUnavailable(true);
          return;
        }
        setUnavailable(false);

        const feed = new ReplayDatafeed(() => snapshotRef.current, {
          loadCandles,
          loadQuotes,
        });
        feedRef.current = feed;

        widget = new library.widget({
          container,
          library_path: '/charting_library/',
          datafeed: feed,
          symbol,
          interval: resolutionForTimeframe(timeframe),
          timezone: 'Etc/UTC',
          locale: 'en',
          autosize: true,
          fullscreen: false,
          theme: 'light',
          loading_screen: { backgroundColor: '#ffffff', foregroundColor: '#149a6e' },
          overrides: WIDGET_OVERRIDES,
          custom_indicators_getter: () =>
            Promise.resolve(scripts.map((script) => compileScript(script, digits))),
          enabled_features: [
            'show_right_widgets_panel_by_default',
            'custom_resolutions',
            'show_symbol_logos',
          ],
          widgetbar: { watchlist: true, details: true, datawindow: true },
        });
        widgetRef.current = widget;

        const handleReady = () => {
          if (cancelled || !widget) return;
          const chart = widget.activeChart();
          chartRef.current = chart;
          setChartGeneration((value) => value + 1);

          symbolSubscription = chart.onSymbolChanged();
          symbolHandler = (info: LibrarySymbolInfo) => {
            if (info.name !== syncRef.current.symbol) syncRef.current.onSymbolChange?.(info.name);
          };
          symbolSubscription.subscribe(null, symbolHandler);

          intervalSubscription = chart.onIntervalChanged();
          intervalHandler = (interval: ResolutionString) => {
            const next = timeframeForResolution(interval);
            if (next && next !== syncRef.current.timeframe) {
              syncRef.current.onTimeframeChange?.(next);
            }
          };
          intervalSubscription.subscribe(null, intervalHandler);

          try {
            const crosshair = chart.crossHairMoved();
            const crosshairHandler = (params: CrossHairMovedEventParams) => {
              crosshairTimeRef.current = typeof params.time === 'number' ? params.time : null;
            };
            crosshair.subscribe(null, crosshairHandler);
            extraCleanups.push(() => crosshair.unsubscribe(null, crosshairHandler));
          } catch {
            /* crosshair tracking is optional */
          }

          try {
            const mouseUpHandler = () => {
              if (!selectingRef.current) return;
              const time = crosshairTimeRef.current;
              if (typeof time === 'number') replayStartRef.current?.(time);
            };
            widget.subscribe('mouse_up', mouseUpHandler);
            extraCleanups.push(() => widget?.unsubscribe('mouse_up', mouseUpHandler));
          } catch {
            /* click-to-start replay is optional */
          }
        };
        if (typeof widget.chartReady === 'function') {
          void widget.chartReady().then(handleReady);
        } else {
          widget.onChartReady(handleReady);
        }
      })
      .catch(() => {
        if (!cancelled) setUnavailable(true);
      });

    return () => {
      cancelled = true;
      if (reloadTimerRef.current !== null) {
        window.clearTimeout(reloadTimerRef.current);
        reloadTimerRef.current = null;
      }
      if (symbolSubscription && symbolHandler) {
        try {
          symbolSubscription.unsubscribe(null, symbolHandler);
        } catch {
          /* the widget may already be gone */
        }
      }
      if (intervalSubscription && intervalHandler) {
        try {
          intervalSubscription.unsubscribe(null, intervalHandler);
        } catch {
          /* the widget may already be gone */
        }
      }
      for (const cleanup of extraCleanups) {
        try {
          cleanup();
        } catch {
          /* the widget may already be gone */
        }
      }
      levelIdsRef.current = [];
      markerIdsRef.current = [];
      feedRef.current?.dispose();
      feedRef.current = null;
      chartRef.current = null;
      widgetRef.current = null;
      try {
        widget?.remove();
      } catch {
        /* the widget may not have finished initializing */
      }
    };
  }, [symbol, timeframe, reloadToken, loadCandles, loadQuotes, scripts, digits]);

  useEffect(() => {
    const widget = widgetRef.current;
    if (!widget || chartGeneration === 0) return undefined;

    let cancelled = false;
    let buttonId: string | null = null;

    const label = replayActive ? 'Exit replay' : replaySelecting ? 'Click a bar' : 'Bar replay';

    void widget.headerReady().then(() => {
      if (cancelled || !widgetRef.current) return;
      buttonId = widgetRef.current.createButton({
        align: 'left',
        useTradingViewStyle: true,
        text: label,
        title: replayActive
          ? 'Exit bar replay'
          : replaySelecting
            ? 'Click a bar on the chart to start the replay'
            : 'Start bar replay',
        onClick: () => replayToggleRef.current?.(),
      });

      const doc = containerRef.current?.querySelector('iframe')?.contentDocument ?? null;
      if (!doc) return;
      for (const button of doc.querySelectorAll('button')) {
        if (button.textContent.trim() !== label || button.querySelector('svg')) continue;
        button.insertAdjacentHTML('afterbegin', REWIND_ICON);
        button.style.display = 'inline-flex';
        button.style.alignItems = 'center';
        button.style.gap = '5px';
      }
    });

    return () => {
      cancelled = true;
      if (!buttonId) return;
      try {
        widgetRef.current?.removeButton(buttonId);
      } catch {
        /* the widget may already be gone */
      }
    };
  }, [chartGeneration, replayActive, replaySelecting]);

  useEffect(() => {
    const previous = previousCursorRef.current;
    previousCursorRef.current = cursor;
    const feed = feedRef.current;
    if (!feed) return;

    const forward = cursor >= previous && cursor - previous <= MAX_PUSH_STEPS;
    if (forward) {
      feed.pushToCursor();
      return;
    }

    if (reloadTimerRef.current !== null) window.clearTimeout(reloadTimerRef.current);
    reloadTimerRef.current = window.setTimeout(() => {
      reloadTimerRef.current = null;
      setReloadToken((value) => value + 1);
    }, RELOAD_DEBOUNCE_MS);
  }, [candles, cursor]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return undefined;

    let cancelled = false;
    const previous = levelIdsRef.current;
    levelIdsRef.current = [];
    for (const id of previous) {
      try {
        chart.removeEntity(id, { disableUndo: true });
      } catch {
        /* shape already removed */
      }
    }

    const snapshot = snapshotRef.current;
    const anchorTime =
      snapshot.candles[Math.min(snapshot.cursor, snapshot.candles.length - 1)]?.time ?? 0;

    void (async () => {
      for (const level of levels) {
        if (!Number.isFinite(level.price) || level.price <= 0) continue;
        try {
          const id = await chart.createShape(
            { time: anchorTime, price: level.price },
            {
              shape: 'horizontal_line',
              text: level.title,
              lock: true,
              disableSelection: true,
              disableSave: true,
              disableUndo: true,
              overrides: {
                linecolor: level.color,
                linestyle: level.style === 'dashed' ? 2 : level.style === 'dotted' ? 1 : 0,
                linewidth: 1,
                showLabel: true,
                textcolor: level.color,
                fontsize: 10,
                horzLabelsAlign: 'right',
                vertLabelsAlign: 'middle',
              },
            },
          );
          if (cancelled) {
            chart.removeEntity(id, { disableUndo: true });
            continue;
          }
          levelIdsRef.current.push(id);
        } catch {
          /* shape creation is best-effort */
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [chartGeneration, levels]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return undefined;

    let cancelled = false;
    const previous = markerIdsRef.current;
    markerIdsRef.current = [];
    for (const id of previous) {
      try {
        chart.removeEntity(id, { disableUndo: true });
      } catch {
        /* shape already removed */
      }
    }

    void (async () => {
      for (const marker of markers) {
        const price =
          marker.price ?? findCandleAtTime(snapshotRef.current.candles, marker.time)?.close;
        if (price === undefined) continue;
        try {
          const id = await chart.createShape(
            { time: marker.time, price },
            {
              shape:
                marker.shape === 'arrowUp'
                  ? 'arrow_up'
                  : marker.shape === 'arrowDown'
                    ? 'arrow_down'
                    : 'text',
              text: marker.text,
              lock: true,
              disableSelection: true,
              disableSave: true,
              disableUndo: true,
              overrides: {
                color: marker.color,
                textcolor: marker.color,
                fontsize: 9,
              },
            },
          );
          if (cancelled) {
            chart.removeEntity(id, { disableUndo: true });
            continue;
          }
          markerIdsRef.current.push(id);
        } catch {
          /* shape creation is best-effort */
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [chartGeneration, markers]);

  return (
    <div className="advanced-chart">
      <div ref={containerRef} className="advanced-chart-widget" />
      {unavailable ? (
        <div className="chart-error">
          <h2>Chart unavailable</h2>
          <p>
            TradingView Advanced Charts is not installed. Copy the licensed library into
            public/charting_library.
          </p>
        </div>
      ) : null}
    </div>
  );
}

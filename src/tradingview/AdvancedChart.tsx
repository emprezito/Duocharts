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
  dark?: boolean;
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

function toolbarSvg(inner: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}

const TOOLBAR_ICONS: Record<string, string> = {
  'linetool-group-cursors': toolbarSvg(
    '<path d="M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z"></path>',
  ),
  'linetool-group-trend-line': toolbarSvg(
    '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"></polyline><polyline points="16 7 22 7 22 13"></polyline>',
  ),
  'linetool-group-gann-and-fibonacci': toolbarSvg(
    '<path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z"></path><path d="m14.5 12.5 2-2"></path><path d="m11.5 9.5 2-2"></path><path d="m8.5 6.5 2-2"></path><path d="m17.5 15.5 2-2"></path>',
  ),
  'linetool-group-patterns': toolbarSvg(
    '<path d="M8.3 10a.7.7 0 0 1-.626-1.079L11.4 3a.7.7 0 0 1 1.198-.043L16.3 8.9a.7.7 0 0 1-.572 1.1Z"></path><rect x="3" y="14" width="7" height="7" rx="1"></rect><circle cx="17.5" cy="17.5" r="3.5"></circle>',
  ),
  'linetool-group-prediction-and-measurement': toolbarSvg(
    '<circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="6"></circle><circle cx="12" cy="12" r="2"></circle>',
  ),
  'linetool-group-geometric-shapes': toolbarSvg(
    '<rect width="18" height="18" x="3" y="3" rx="2"></rect>',
  ),
  'linetool-group-annotation': toolbarSvg(
    '<polyline points="4 7 4 4 20 4 20 7"></polyline><line x1="9" x2="15" y1="20" y2="20"></line><line x1="12" x2="12" y1="4" y2="20"></line>',
  ),
  'linetool-group-font-icons': toolbarSvg(
    '<circle cx="12" cy="12" r="10"></circle><path d="M8 14s1.5 2 4 2 4-2 4-2"></path><line x1="9" x2="9.01" y1="9" y2="9"></line><line x1="15" x2="15.01" y1="9" y2="9"></line>',
  ),
  measure: toolbarSvg(
    '<polyline points="18 8 22 12 18 16"></polyline><polyline points="6 8 2 12 6 16"></polyline><line x1="2" x2="22" y1="12" y2="12"></line>',
  ),
  zoom: toolbarSvg(
    '<circle cx="11" cy="11" r="8"></circle><line x1="21" x2="16.65" y1="21" y2="16.65"></line><line x1="11" x2="11" y1="8" y2="14"></line><line x1="8" x2="14" y1="11" y2="11"></line>',
  ),
  'magnet-button': toolbarSvg(
    '<path d="m6 15-4-4 6.75-6.77a7.79 7.79 0 0 1 11 11L13 22l-4-4 6.39-6.36a2.14 2.14 0 0 0-3-3L6 15"></path><path d="m5 8 4 4"></path><path d="m12 15 4 4"></path>',
  ),
  drawginmode: toolbarSvg(
    '<path d="M15.707 21.293a1 1 0 0 1-1.414 0l-1.586-1.586a1 1 0 0 1 0-1.414l5.586-5.586a1 1 0 0 1 1.414 0l1.586 1.586a1 1 0 0 1 0 1.414z"></path><path d="m18 13-1.375-6.874a1 1 0 0 0-.746-.776L3.235 2.028a1 1 0 0 0-1.207 1.207L5.35 15.879a1 1 0 0 0 .776.746L13 18"></path><path d="m2.3 2.3 7.286 7.286"></path><circle cx="11" cy="11" r="2"></circle>',
  ),
  'lock-all': toolbarSvg(
    '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path>',
  ),
  'hide-all': toolbarSvg(
    '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"></path><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"></path><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"></path><path d="m2 2 20 20"></path>',
  ),
  removeAllDrawingTools: toolbarSvg(
    '<path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path><line x1="10" x2="10" y1="11" y2="17"></line><line x1="14" x2="14" y1="11" y2="17"></line>',
  ),
  showObjectsTree: toolbarSvg(
    '<path d="M21 12h-8"></path><path d="M21 6H8"></path><path d="M21 18h-8"></path><path d="M3 6v4c0 1.1.9 2 2 2h3"></path><path d="M3 10v6c0 1.1.9 2 2 2h3"></path>',
  ),
};

function applyChartBranding(container: HTMLElement): void {
  const doc = container.querySelector('iframe')?.contentDocument;
  const wrapper = doc?.querySelector('.chart-gui-wrapper');
  if (!doc || !wrapper || wrapper.querySelector('[data-noiz-brand]')) return;

  const cover = doc.createElement('div');
  cover.setAttribute('data-noiz-brand', 'true');
  cover.style.cssText =
    'position:absolute;left:14px;bottom:20px;width:24px;height:22px;z-index:6;display:flex;align-items:center;justify-content:center;background:#000;border-radius:4px;pointer-events:none;';

  const logo = doc.createElement('img');
  logo.src = '/brand/duochartts-emblem.png';
  logo.alt = '';
  logo.style.cssText = 'display:block;width:20px;height:20px;';

  cover.appendChild(logo);
  wrapper.appendChild(cover);
}

function applyToolbarIcons(container: HTMLElement): void {
  const doc = container.querySelector('iframe')?.contentDocument;
  if (!doc) return;
  for (const [name, icon] of Object.entries(TOOLBAR_ICONS)) {
    for (const element of doc.querySelectorAll(`[data-name="${name}"]`)) {
      const current = element.querySelector('svg');
      if (!current || current.getAttribute('data-noiz-icon') === 'true') continue;
      const template = doc.createElement('template');
      template.innerHTML = icon;
      const replacement = template.content.firstElementChild;
      if (!replacement) continue;
      replacement.setAttribute('data-noiz-icon', 'true');
      current.replaceWith(replacement);
    }
  }
}

const DAY_SECONDS = 86400;
const RELOAD_DEBOUNCE_MS = 250;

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

const DARK_WIDGET_OVERRIDES: Record<string, unknown> = {
  'paneProperties.background': '#131722',
  'paneProperties.backgroundType': 'solid',
  'paneProperties.vertGridProperties.color': '#1e222d',
  'paneProperties.horzGridProperties.color': '#1e222d',
  'scalesProperties.textColor': '#9598a1',
  'scalesProperties.lineColor': '#363a45',
  'mainSeriesProperties.candleStyle.upColor': '#26a69a',
  'mainSeriesProperties.candleStyle.downColor': '#ef5350',
  'mainSeriesProperties.candleStyle.borderUpColor': '#26a69a',
  'mainSeriesProperties.candleStyle.borderDownColor': '#ef5350',
  'mainSeriesProperties.candleStyle.wickUpColor': '#26a69a',
  'mainSeriesProperties.candleStyle.wickDownColor': '#ef5350',
};

export function AdvancedChart({
  candles,
  cursor,
  digits,
  symbol,
  description,
  instruments,
  scripts,
  dark = false,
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
          theme: dark ? 'dark' : 'light',
          toolbar_bg: dark ? '#131722' : '#ffffff',
          loading_screen: {
            backgroundColor: dark ? '#131a16' : '#ffffff',
            foregroundColor: '#149a6e',
          },
          custom_font_family: "'Poppins', 'Trebuchet MS', Arial, sans-serif",
          custom_css_url: dark ? '/chart-theme-dark.css' : '/chart-theme.css',
          overrides: dark ? DARK_WIDGET_OVERRIDES : WIDGET_OVERRIDES,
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

          let toolbarObserver: MutationObserver | null = null;
          const themeToolbar = () => {
            applyToolbarIcons(container);
            applyChartBranding(container);
            if (toolbarObserver) return;
            const anchor = container
              .querySelector('iframe')
              ?.contentDocument?.querySelector('[data-name="linetool-group-cursors"]');
            const toolbar = anchor?.parentElement ?? null;
            if (!toolbar) return;
            toolbarObserver = new MutationObserver(() => applyToolbarIcons(container));
            toolbarObserver.observe(toolbar, { childList: true, subtree: true });
          };
          themeToolbar();
          const themeTimer = window.setInterval(themeToolbar, 400);
          const themeStop = window.setTimeout(() => window.clearInterval(themeTimer), 15000);
          extraCleanups.push(() => {
            window.clearInterval(themeTimer);
            window.clearTimeout(themeStop);
            toolbarObserver?.disconnect();
          });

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
  }, [symbol, timeframe, reloadToken, loadCandles, loadQuotes, scripts, digits, dark]);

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

    if (cursor >= previous) {
      if (reloadTimerRef.current !== null) {
        window.clearTimeout(reloadTimerRef.current);
        reloadTimerRef.current = null;
      }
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






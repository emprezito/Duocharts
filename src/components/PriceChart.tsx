import { useEffect, useMemo, useRef } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  createTextWatermark,
  type CandlestickData,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type ITextWatermarkPluginApi,
  type MouseEventParams,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { Candle, ChartLevel, ChartMarker, IndicatorSettings } from '../types';
import { formatTime } from '../lib/format';
import {
  atr,
  bollinger,
  ema,
  macd,
  rsi,
  sma,
  stochastic,
  vwap,
  type LinePoint,
} from '../lib/indicators';

function toLineData(points: LinePoint[]) {
  return points.map((point) => ({ time: point.time as UTCTimestamp, value: point.value }));
}

function percentile(values: number[], ratio: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * ratio)));
  return sorted[index];
}

export type PriceChartProps = {
  candles: Candle[];
  digits: number;
  symbol: string;
  timeframe: string;
  fitKey?: string;
  className?: string;
  indicators?: IndicatorSettings;
  levels?: ChartLevel[];
  markers?: ChartMarker[];
  onHoverCandle?: (candle: Candle | null) => void;
};

type PaneGroup = {
  series: (ISeriesApi<'Line'> | ISeriesApi<'Histogram'>)[];
  guides?: IPriceLine[];
};

type PaneRegistry = {
  rsi?: PaneGroup;
  macd?: PaneGroup;
  stochastic?: PaneGroup;
  atr?: PaneGroup;
};

const OVERLAY_COLORS = {
  sma: '#2f6fe0',
  ema: '#c2751f',
  bollinger: '#8a63d2',
  vwap: '#0f9b9b',
};

function lineStyleFor(style: ChartLevel['style']): LineStyle {
  if (style === 'dashed') return LineStyle.Dashed;
  if (style === 'dotted') return LineStyle.Dotted;
  return LineStyle.Solid;
}

export function PriceChart({
  candles,
  digits,
  symbol,
  timeframe,
  fitKey,
  className,
  indicators,
  levels = [],
  markers = [],
  onHoverCandle,
}: PriceChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const watermarkRef = useRef<ITextWatermarkPluginApi<Time> | null>(null);
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const overlayRef = useRef<Record<string, ISeriesApi<'Line'>>>({});
  const paneRef = useRef<PaneRegistry>({});
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const fitKeyRef = useRef('');
  const hoverRef = useRef(onHoverCandle);
  const indicatorsRef = useRef<IndicatorSettings | undefined>(indicators);

  useEffect(() => {
    hoverRef.current = onHoverCandle;
  }, [onHoverCandle]);

  useEffect(() => {
    indicatorsRef.current = indicators;
  }, [indicators]);

  const paneKey = useMemo(() => {
    if (!indicators) return '';
    return [
      indicators.rsi.enabled ? `rsi:${indicators.rsi.period}` : '',
      indicators.macd.enabled
        ? `macd:${indicators.macd.fast}:${indicators.macd.slow}:${indicators.macd.signal}`
        : '',
      indicators.stochastic.enabled ? `stoch:${indicators.stochastic.k}:${indicators.stochastic.d}` : '',
      indicators.atr.enabled ? `atr:${indicators.atr.period}` : '',
    ]
      .filter(Boolean)
      .join('|');
  }, [indicators]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const chart = createChart(container, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: '#ffffff' },
        textColor: '#818b7f',
        fontFamily: "'Trebuchet MS', Arial, sans-serif",
        fontSize: 10,
        attributionLogo: true,
      },
      grid: {
        vertLines: { color: '#eff1eb' },
        horzLines: { color: '#eff1eb' },
      },
      rightPriceScale: {
        borderColor: '#e5e8e0',
        scaleMargins: { top: 0.07, bottom: 0.22 },
      },
      timeScale: {
        borderColor: '#e5e8e0',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 2,
        barSpacing: 8,
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: '#a9b2a5',
          style: LineStyle.Dashed,
          labelBackgroundColor: '#172014',
        },
        horzLine: {
          color: '#a9b2a5',
          style: LineStyle.Dashed,
          labelBackgroundColor: '#172014',
        },
      },
      localization: {
        timeFormatter: (time: Time) => `${formatTime(Number(time))} UTC`,
      },
    });

    const candlesSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#149a6e',
      downColor: '#e15d6f',
      borderVisible: false,
      wickUpColor: '#149a6e',
      wickDownColor: '#e15d6f',
      priceLineVisible: true,
      priceLineColor: '#9aa497',
      priceLineStyle: LineStyle.Dotted,
      lastValueVisible: true,
    });

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceScaleId: '',
      priceFormat: { type: 'volume' },
      priceLineVisible: false,
      lastValueVisible: false,
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.78, bottom: 0 },
    });

    const overlay: Record<string, ISeriesApi<'Line'>> = {
      sma: chart.addSeries(LineSeries, {
        color: OVERLAY_COLORS.sma,
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        visible: false,
      }),
      ema: chart.addSeries(LineSeries, {
        color: OVERLAY_COLORS.ema,
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        visible: false,
      }),
      bbUpper: chart.addSeries(LineSeries, {
        color: OVERLAY_COLORS.bollinger,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        visible: false,
      }),
      bbMiddle: chart.addSeries(LineSeries, {
        color: OVERLAY_COLORS.bollinger,
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        visible: false,
      }),
      bbLower: chart.addSeries(LineSeries, {
        color: OVERLAY_COLORS.bollinger,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        visible: false,
      }),
      vwap: chart.addSeries(LineSeries, {
        color: OVERLAY_COLORS.vwap,
        lineWidth: 2,
        lineStyle: LineStyle.Dotted,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        visible: false,
      }),
    };

    const pane = chart.panes()[0];
    if (pane) {
      watermarkRef.current = createTextWatermark(pane, {
        horzAlign: 'center',
        vertAlign: 'center',
        lines: [],
      });
    }

    markersRef.current = createSeriesMarkers(candlesSeries, []);

    chartRef.current = chart;
    candleRef.current = candlesSeries;
    volumeRef.current = volumeSeries;
    overlayRef.current = overlay;

    const handleCrosshair = (event: MouseEventParams<Time>) => {
      const series = candleRef.current;
      if (!series || !event.time || !event.point) {
        hoverRef.current?.(null);
        return;
      }
      const data = event.seriesData.get(series) as CandlestickData<Time> | undefined;
      if (!data) {
        hoverRef.current?.(null);
        return;
      }
      hoverRef.current?.({
        time: Number(event.time),
        open: data.open,
        high: data.high,
        low: data.low,
        close: data.close,
        volume: 0,
      });
    };
    chart.subscribeCrosshairMove(handleCrosshair);

    return () => {
      chart.unsubscribeCrosshairMove(handleCrosshair);
      chart.remove();
      chartRef.current = null;
      candleRef.current = null;
      volumeRef.current = null;
      watermarkRef.current = null;
      markersRef.current = null;
      overlayRef.current = {};
      paneRef.current = {};
      priceLinesRef.current = [];
      fitKeyRef.current = '';
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const previousRange = chart.timeScale().getVisibleLogicalRange();

    const registry = paneRef.current;
    for (const group of Object.values(registry)) {
      for (const entry of group.series) chart.removeSeries(entry);
    }
    paneRef.current = {};

    while (chart.panes().length > 1) {
      chart.removePane(chart.panes().length - 1);
    }

    const settings = indicatorsRef.current;
    if (!settings) return;

    if (settings.rsi.enabled) {
      const pane = chart.addPane();
      pane.setHeight(112);
      const series = pane.addSeries(LineSeries, {
        color: '#2f6fe0',
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: true,
        priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      });
      const upper = series.createPriceLine({
        price: 70,
        color: '#d9ded3',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: false,
        title: '',
      });
      const lower = series.createPriceLine({
        price: 30,
        color: '#d9ded3',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: false,
        title: '',
      });
      paneRef.current.rsi = { series: [series], guides: [upper, lower] };
    }

    if (settings.macd.enabled) {
      const pane = chart.addPane();
      pane.setHeight(112);
      const histogram = pane.addSeries(HistogramSeries, {
        priceLineVisible: false,
        lastValueVisible: false,
        priceFormat: { type: 'price', precision: 4, minMove: 0.0001 },
      });
      const macdSeries = pane.addSeries(LineSeries, {
        color: '#2f6fe0',
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
        priceFormat: { type: 'price', precision: 4, minMove: 0.0001 },
      });
      const signalSeries = pane.addSeries(LineSeries, {
        color: '#c2751f',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        priceFormat: { type: 'price', precision: 4, minMove: 0.0001 },
      });
      paneRef.current.macd = { series: [histogram, macdSeries, signalSeries] };
    }

    if (settings.stochastic.enabled) {
      const pane = chart.addPane();
      pane.setHeight(112);
      const kSeries = pane.addSeries(LineSeries, {
        color: '#8a63d2',
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: true,
        priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      });
      const dSeries = pane.addSeries(LineSeries, {
        color: '#c2751f',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      });
      paneRef.current.stochastic = { series: [kSeries, dSeries] };
    }

    if (settings.atr.enabled) {
      const pane = chart.addPane();
      pane.setHeight(112);
      const series = pane.addSeries(LineSeries, {
        color: '#0f9b9b',
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: true,
        priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      });
      paneRef.current.atr = { series: [series] };
    }

    if (previousRange) {
      chart.timeScale().setVisibleLogicalRange(previousRange);
    }
  }, [paneKey]);

  useEffect(() => {
    const chart = chartRef.current;
    const candlesSeries = candleRef.current;
    const volumeSeries = volumeRef.current;
    if (!chart || !candlesSeries || !volumeSeries) return;

    const minMove = 1 / 10 ** digits;
    candlesSeries.applyOptions({
      priceFormat: { type: 'price', precision: digits, minMove },
    });
    chart.timeScale().applyOptions({
      timeVisible: !['D1', 'W1'].includes(timeframe),
    });

    candlesSeries.setData(
      candles.map((candle) => ({
        time: candle.time as UTCTimestamp,
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
      })),
    );

    const volumeValues = candles
      .map((candle) => candle.volume)
      .filter((value) => Number.isFinite(value) && value > 0);
    const volumeCap = volumeValues.length ? percentile(volumeValues, 0.95) : 1;
    volumeSeries.applyOptions({
      autoscaleInfoProvider: () => ({
        priceRange: { minValue: 0, maxValue: volumeCap },
      }),
    });
    volumeSeries.setData(
      candles.map((candle) => ({
        time: candle.time as UTCTimestamp,
        value: Math.min(candle.volume, volumeCap),
        color:
          candle.close >= candle.open
            ? 'rgba(20, 154, 110, 0.3)'
            : 'rgba(225, 93, 111, 0.24)',
      })),
    );

    const overlay = overlayRef.current;
    const settings = indicatorsRef.current;

    overlay.sma?.applyOptions({ visible: Boolean(settings?.sma.enabled) });
    overlay.ema?.applyOptions({ visible: Boolean(settings?.ema.enabled) });
    overlay.bbUpper?.applyOptions({ visible: Boolean(settings?.bollinger.enabled) });
    overlay.bbMiddle?.applyOptions({ visible: Boolean(settings?.bollinger.enabled) });
    overlay.bbLower?.applyOptions({ visible: Boolean(settings?.bollinger.enabled) });
    overlay.vwap?.applyOptions({ visible: Boolean(settings?.vwap.enabled) });

    overlay.sma?.setData(settings?.sma.enabled ? toLineData(sma(candles, settings.sma.period)) : []);
    overlay.ema?.setData(settings?.ema.enabled ? toLineData(ema(candles, settings.ema.period)) : []);

    if (settings?.bollinger.enabled) {
      const bands = bollinger(candles, settings.bollinger.period, settings.bollinger.multiplier);
      overlay.bbUpper?.setData(toLineData(bands.upper));
      overlay.bbMiddle?.setData(toLineData(bands.middle));
      overlay.bbLower?.setData(toLineData(bands.lower));
    } else {
      overlay.bbUpper?.setData([]);
      overlay.bbMiddle?.setData([]);
      overlay.bbLower?.setData([]);
    }

    overlay.vwap?.setData(settings?.vwap.enabled ? toLineData(vwap(candles)) : []);

    const registry = paneRef.current;

    if (settings?.rsi.enabled && registry.rsi) {
      registry.rsi.series[0].setData(toLineData(rsi(candles, settings.rsi.period)));
    }

    if (settings?.macd.enabled && registry.macd) {
      const points = macd(candles, settings.macd.fast, settings.macd.slow, settings.macd.signal);
      registry.macd.series[0].setData(
        points.histogram.map((point) => ({
          time: point.time as UTCTimestamp,
          value: point.value,
          color:
            point.value >= 0 ? 'rgba(20, 154, 110, 0.45)' : 'rgba(225, 93, 111, 0.4)',
        })),
      );
      registry.macd.series[1].setData(toLineData(points.macd));
      registry.macd.series[2].setData(toLineData(points.signal));
    }

    if (settings?.stochastic.enabled && registry.stochastic) {
      const points = stochastic(candles, settings.stochastic.k, settings.stochastic.d);
      registry.stochastic.series[0].setData(toLineData(points.k));
      registry.stochastic.series[1].setData(toLineData(points.d));
    }

    if (settings?.atr.enabled && registry.atr) {
      registry.atr.series[0].setData(toLineData(atr(candles, settings.atr.period)));
    }

    const nextFitKey = fitKey ?? `${symbol}:${timeframe}`;
    if (fitKeyRef.current !== nextFitKey) {
      const timeScale = chart.timeScale();
      const width = timeScale.width();
      const count = candles.length;
      if (width > 0 && count > 0) {
        const spacing = width / (count + 2);
        const padding = Math.min(12, Math.max(1, Math.ceil(18 / spacing)));
        timeScale.setVisibleLogicalRange({ from: -padding, to: count - 1 + 2 });
      } else {
        timeScale.fitContent();
      }
      fitKeyRef.current = nextFitKey;
    }
  }, [candles, digits, fitKey, symbol, timeframe, indicators]);

  useEffect(() => {
    const candlesSeries = candleRef.current;
    if (!candlesSeries) return;

    for (const line of priceLinesRef.current) candlesSeries.removePriceLine(line);
    priceLinesRef.current = levels
      .filter((level) => Number.isFinite(level.price) && level.price > 0)
      .map((level) =>
        candlesSeries.createPriceLine({
          price: level.price,
          color: level.color,
          lineWidth: 1,
          lineStyle: lineStyleFor(level.style),
          axisLabelVisible: true,
          title: level.title,
        }),
      );
  }, [levels]);

  useEffect(() => {
    markersRef.current?.setMarkers(
      markers.map((marker) => ({
        time: marker.time as UTCTimestamp,
        position: marker.position,
        shape: marker.shape,
        color: marker.color,
        text: marker.text,
      })),
    );
  }, [markers]);

  useEffect(() => {
    watermarkRef.current?.applyOptions({
      lines: [
        {
          text: symbol,
          color: 'rgba(23, 32, 20, 0.045)',
          fontSize: 74,
          fontFamily: 'Trebuchet MS, Arial, sans-serif',
        },
        {
          text: timeframe,
          color: 'rgba(23, 32, 20, 0.035)',
          fontSize: 18,
          fontFamily: "'Trebuchet MS', Arial, sans-serif",
        },
      ],
    });
  }, [symbol, timeframe]);

  return (
    <div
      className={`pricechart${className ? ` ${className}` : ''}`}
      ref={containerRef}
      aria-label={`${symbol} ${timeframe} candlestick chart`}
    />
  );
}


import { useEffect, useRef } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineStyle,
  createChart,
  createTextWatermark,
  type CandlestickData,
  type IChartApi,
  type ISeriesApi,
  type ITextWatermarkPluginApi,
  type MouseEventParams,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { Candle } from '../types';
import { formatTime } from '../lib/format';

type PriceChartProps = {
  candles: Candle[];
  digits: number;
  symbol: string;
  timeframe: string;
  fitKey?: string;
  className?: string;
  onHoverCandle?: (candle: Candle | null) => void;
};

export function PriceChart({
  candles,
  digits,
  symbol,
  timeframe,
  fitKey,
  className,
  onHoverCandle,
}: PriceChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const watermarkRef = useRef<ITextWatermarkPluginApi<Time> | null>(null);
  const fitKeyRef = useRef('');
  const hoverRef = useRef(onHoverCandle);

  useEffect(() => {
    hoverRef.current = onHoverCandle;
  }, [onHoverCandle]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const chart = createChart(container, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: '#ffffff' },
        textColor: '#818b7f',
        fontFamily: "'DM Mono', monospace",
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
      scaleMargins: { top: 0.84, bottom: 0 },
    });

    const pane = chart.panes()[0];
    if (pane) {
      watermarkRef.current = createTextWatermark(pane, {
        horzAlign: 'center',
        vertAlign: 'center',
        lines: [],
      });
    }

    chartRef.current = chart;
    candleRef.current = candlesSeries;
    volumeRef.current = volumeSeries;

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
      fitKeyRef.current = '';
    };
  }, []);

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

    volumeSeries.setData(
      candles.map((candle) => ({
        time: candle.time as UTCTimestamp,
        value: candle.volume,
        color:
          candle.close >= candle.open
            ? 'rgba(20, 154, 110, 0.18)'
            : 'rgba(225, 93, 111, 0.15)',
      })),
    );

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
  }, [candles, digits, fitKey, symbol, timeframe]);

  useEffect(() => {
    watermarkRef.current?.applyOptions({
      lines: [
        {
          text: symbol,
          color: 'rgba(23, 32, 20, 0.045)',
          fontSize: 74,
          fontFamily: 'Manrope, sans-serif',
        },
        {
          text: timeframe,
          color: 'rgba(23, 32, 20, 0.035)',
          fontSize: 18,
          fontFamily: "'DM Mono', monospace",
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

import { useEffect, useState } from 'react';
import { loadCandles } from '../lib/api';
import { formatPercent, formatPrice } from '../lib/format';
import type { Candle, Instrument, Quote } from '../types';
import { PairIcon } from './PairIcon';

export type PairDetailsProps = {
  symbol: string;
  instruments: Instrument[];
  quote: Quote | null;
};

type Details = {
  day: Candle | null;
  averageVolume: number | null;
  yearLow: number | null;
  yearHigh: number | null;
};

const EMPTY_DETAILS: Details = { day: null, averageVolume: null, yearLow: null, yearHigh: null };

function categoryFor(symbol: string): string {
  if (/^(XAU|XAG)/.test(symbol)) return 'Metal';
  if (/^(BTC|ETH|SOL|BNB|XRP|LTC|BCH)/.test(symbol)) return 'Crypto';
  return 'Forex';
}

function marketOpen(symbol: string, now = new Date()): boolean {
  if (categoryFor(symbol) === 'Crypto') return true;
  const day = now.getUTCDay();
  const hour = now.getUTCHours();
  if (day === 6) return false;
  if (day === 0) return hour >= 21;
  if (day === 5) return hour < 21;
  return true;
}

function compact(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (Math.abs(value) >= 1e9) return `${(value / 1e9).toFixed(2)} B`;
  if (Math.abs(value) >= 1e6) return `${(value / 1e6).toFixed(2)} M`;
  if (Math.abs(value) >= 1e3) return `${(value / 1e3).toFixed(2)} K`;
  return String(Math.round(value));
}

function RangeBar({ low, high, value }: { low: number; high: number; value: number }) {
  const position =
    high > low ? Math.min(100, Math.max(0, ((value - low) / (high - low)) * 100)) : 50;
  return (
    <div className="range-bar" aria-hidden="true">
      <span className="range-bar-fill" style={{ width: `${position}%` }} />
      <span className="range-bar-thumb" style={{ left: `${position}%` }} />
    </div>
  );
}

export function PairDetails({ symbol, instruments, quote }: PairDetailsProps) {
  const [details, setDetails] = useState<Details>(EMPTY_DETAILS);

  useEffect(() => {
    let alive = true;
    setDetails(EMPTY_DETAILS);
    Promise.all([
      loadCandles(symbol, 'D1', 31).catch(() => null),
      loadCandles(symbol, 'W1', 53).catch(() => null),
    ]).then(([daily, weekly]) => {
      if (!alive) return;
      const dayCandles = daily?.candles ?? [];
      const recent = dayCandles.slice(-30);
      const weeks = (weekly?.candles ?? []).slice(-52);
      setDetails({
        day: dayCandles[dayCandles.length - 1] ?? null,
        averageVolume: recent.length
          ? recent.reduce((sum, candle) => sum + candle.volume, 0) / recent.length
          : null,
        yearLow: weeks.length ? Math.min(...weeks.map((candle) => candle.low)) : null,
        yearHigh: weeks.length ? Math.max(...weeks.map((candle) => candle.high)) : null,
      });
    });
    return () => {
      alive = false;
    };
  }, [symbol]);

  const instrument =
    instruments.find((entry) => entry.symbol === symbol) ?? instruments[0] ?? null;
  const digits = instrument?.digits ?? 2;
  const hasLast = Boolean(quote && Number.isFinite(quote.last) && quote.last > 0);
  const last = quote ? (hasLast ? quote.last : (quote.bid + quote.ask) / 2) : null;
  const change = quote && hasLast && Number.isFinite(quote.change) ? quote.change : null;
  const changePercent =
    quote && hasLast && Number.isFinite(quote.change_percent) ? quote.change_percent : null;
  const direction = change === null ? '' : change >= 0 ? 'is-up' : 'is-down';
  const open = marketOpen(symbol);
  const volumePct =
    details.day && details.averageVolume
      ? Math.min(100, (details.day.volume / details.averageVolume) * 100)
      : null;

  return (
    <section className="watch-details" aria-label={`${symbol} details`}>
      <header className="watch-details-head">
        <PairIcon symbol={symbol} size={26} />
        <span>
          <strong>{symbol}</strong>
          <small>{instrument?.description ?? 'Unknown instrument'} · MERIDIAN</small>
        </span>
      </header>

      <div className="watch-details-tags">
        <span>Spot</span>
        <span>{categoryFor(symbol)}</span>
      </div>

      <div className="watch-details-price">
        <strong>{last === null || !Number.isFinite(last) ? '—' : formatPrice(last, digits)}</strong>
        <span className="watch-details-currency">USD</span>
        {change !== null ? (
          <span className={direction}>{formatPrice(change, digits)}</span>
        ) : null}
        {changePercent !== null ? (
          <span className={direction}>{formatPercent(changePercent)}</span>
        ) : null}
      </div>

      <p className={`watch-details-status ${open ? 'is-open' : 'is-closed'}`}>
        <span className="watch-details-dot" />
        {open ? 'Market Open' : 'Market Closed'}
      </p>

      {details.day ? (
        <>
          <div className="watch-volume-row">
            <div>
              <span>Volume</span>
              <b>{compact(details.day.volume)}</b>
            </div>
            <div className="is-right">
              <span>Avg. volume (30D)</span>
              <b>{compact(details.averageVolume)}</b>
            </div>
          </div>
          <div className="watch-volume-gauge" aria-hidden="true">
            <span style={{ width: `${volumePct ?? 0}%` }} />
          </div>
        </>
      ) : null}

      {details.day ? (
        <div className="watch-range-row">
          <div className="watch-range-labels">
            <span>{formatPrice(details.day.low, digits)}</span>
            <span>Day range</span>
            <span>{formatPrice(details.day.high, digits)}</span>
          </div>
          <RangeBar low={details.day.low} high={details.day.high} value={last ?? details.day.close} />
        </div>
      ) : null}

      {details.yearLow !== null && details.yearHigh !== null ? (
        <div className="watch-range-row">
          <div className="watch-range-labels">
            <span>{formatPrice(details.yearLow, digits)}</span>
            <span>52-week range</span>
            <span>{formatPrice(details.yearHigh, digits)}</span>
          </div>
          <RangeBar
            low={details.yearLow}
            high={details.yearHigh}
            value={last ?? details.yearHigh}
          />
        </div>
      ) : null}
    </section>
  );
}

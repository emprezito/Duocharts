import { ema, rsi } from './indicators';
import type { Candle } from '../types';

export type BiasLabel = 'Bullish' | 'Bearish' | 'Neutral';

export type BiasResult = {
  label: BiasLabel;
  score: number;
  reasons: string[];
};

export type BiasSettings = {
  pairs: string[];
  last: Record<string, BiasLabel>;
  notify: boolean;
};

const STORAGE_KEY = 'noizlabs.bias';

const DEFAULT_SETTINGS: BiasSettings = { pairs: [], last: {}, notify: false };

export function readBiasSettings(): BiasSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_SETTINGS;
    const record = parsed as Partial<BiasSettings>;
    return {
      pairs: Array.isArray(record.pairs)
        ? record.pairs.filter((entry): entry is string => typeof entry === 'string')
        : [],
      last: record.last && typeof record.last === 'object' ? (record.last as Record<string, BiasLabel>) : {},
      notify: Boolean(record.notify),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function writeBiasSettings(settings: BiasSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    /* storage can be unavailable */
  }
}

function lastValue(points: { value: number }[]): number | null {
  return points.length ? points[points.length - 1].value : null;
}

/**
 * Rule-based directional bias from the loaded candles:
 * EMA trend, price vs EMA 200, RSI momentum and 5-bar drift.
 */
export function computeBias(candles: Candle[]): BiasResult | null {
  if (candles.length < 30) return null;

  const last = candles[candles.length - 1].close;
  const fiveBack = candles.length > 5 ? candles[candles.length - 6].close : null;
  const ema20 = lastValue(ema(candles, 20));
  const ema50 = lastValue(ema(candles, 50));
  const ema200 = lastValue(ema(candles, Math.min(200, candles.length)));
  const rsi14 = lastValue(rsi(candles, 14));

  let score = 0;
  const reasons: string[] = [];

  if (ema20 !== null && ema50 !== null) {
    if (ema20 >= ema50) {
      score += 1;
      reasons.push('EMA 20 above EMA 50');
    } else {
      score -= 1;
      reasons.push('EMA 20 below EMA 50');
    }
  }

  if (ema200 !== null) {
    if (last >= ema200) {
      score += 1;
      reasons.push('Price above EMA 200');
    } else {
      score -= 1;
      reasons.push('Price below EMA 200');
    }
  }

  if (rsi14 !== null) {
    if (rsi14 >= 55) {
      score += 1;
      reasons.push(`RSI ${rsi14.toFixed(0)} strong`);
    } else if (rsi14 <= 45) {
      score -= 1;
      reasons.push(`RSI ${rsi14.toFixed(0)} weak`);
    } else {
      reasons.push(`RSI ${rsi14.toFixed(0)} flat`);
    }
  }

  if (fiveBack !== null) {
    if (last > fiveBack) {
      score += 1;
      reasons.push('Higher over 5 bars');
    } else if (last < fiveBack) {
      score -= 1;
      reasons.push('Lower over 5 bars');
    }
  }

  const label: BiasLabel = score >= 2 ? 'Bullish' : score <= -2 ? 'Bearish' : 'Neutral';
  return { label, score, reasons };
}

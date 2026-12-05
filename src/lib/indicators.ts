import type { Candle } from '../types';

export type LinePoint = { time: number; value: number };

export type BandPoints = {
  upper: LinePoint[];
  middle: LinePoint[];
  lower: LinePoint[];
};

export type MacdPoints = {
  macd: LinePoint[];
  signal: LinePoint[];
  histogram: { time: number; value: number }[];
};

export type StochasticPoints = {
  k: LinePoint[];
  d: LinePoint[];
};

function closes(candles: Candle[]): number[] {
  return candles.map((candle) => candle.close);
}

export function sma(candles: Candle[], period: number): LinePoint[] {
  const result: LinePoint[] = [];
  if (period < 1) return result;
  const values = closes(candles);
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) {
      result.push({ time: candles[i].time, value: sum / period });
    }
  }
  return result;
}

export function ema(candles: Candle[], period: number): LinePoint[] {
  const result: LinePoint[] = [];
  if (period < 1 || candles.length < period) return result;
  const values = closes(candles);
  const multiplier = 2 / (period + 1);

  let seed = 0;
  for (let i = 0; i < period; i += 1) seed += values[i];
  let previous = seed / period;
  result.push({ time: candles[period - 1].time, value: previous });

  for (let i = period; i < values.length; i += 1) {
    previous = (values[i] - previous) * multiplier + previous;
    result.push({ time: candles[i].time, value: previous });
  }
  return result;
}

export function bollinger(candles: Candle[], period: number, multiplier: number): BandPoints {
  const upper: LinePoint[] = [];
  const middle: LinePoint[] = [];
  const lower: LinePoint[] = [];
  if (period < 2 || candles.length < period) return { upper, middle, lower };

  const values = closes(candles);
  for (let i = period - 1; i < values.length; i += 1) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j += 1) sum += values[j];
    const mean = sum / period;

    let variance = 0;
    for (let j = i - period + 1; j <= i; j += 1) {
      const diff = values[j] - mean;
      variance += diff * diff;
    }
    const deviation = Math.sqrt(variance / period);

    upper.push({ time: candles[i].time, value: mean + deviation * multiplier });
    middle.push({ time: candles[i].time, value: mean });
    lower.push({ time: candles[i].time, value: mean - deviation * multiplier });
  }
  return { upper, middle, lower };
}

export function rsi(candles: Candle[], period: number): LinePoint[] {
  const result: LinePoint[] = [];
  if (period < 1 || candles.length <= period) return result;
  const values = closes(candles);

  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i += 1) {
    const change = values[i] - values[i - 1];
    if (change >= 0) gain += change;
    else loss -= change;
  }
  let averageGain = gain / period;
  let averageLoss = loss / period;

  const push = (index: number) => {
    if (averageLoss === 0) {
      result.push({ time: candles[index].time, value: 100 });
      return;
    }
    const rs = averageGain / averageLoss;
    result.push({ time: candles[index].time, value: 100 - 100 / (1 + rs) });
  };

  push(period);

  for (let i = period + 1; i < values.length; i += 1) {
    const change = values[i] - values[i - 1];
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? -change : 0;
    averageGain = (averageGain * (period - 1) + gain) / period;
    averageLoss = (averageLoss * (period - 1) + loss) / period;
    push(i);
  }
  return result;
}

export function macd(
  candles: Candle[],
  fastPeriod: number,
  slowPeriod: number,
  signalPeriod: number,
): MacdPoints {
  const empty: MacdPoints = { macd: [], signal: [], histogram: [] };
  if (candles.length < slowPeriod + signalPeriod) return empty;

  const fast = ema(candles, fastPeriod);
  const slow = ema(candles, slowPeriod);
  const fastByTime = new Map(fast.map((point) => [point.time, point.value]));
  const slowByTime = new Map(slow.map((point) => [point.time, point.value]));

  const macdLine: LinePoint[] = [];
  for (const point of slow) {
    const fastValue = fastByTime.get(point.time);
    if (fastValue === undefined) continue;
    macdLine.push({ time: point.time, value: fastValue - point.value });
  }
  if (macdLine.length < signalPeriod) return empty;

  const signalValues: number[] = [];
  let seed = 0;
  for (let i = 0; i < signalPeriod; i += 1) seed += macdLine[i].value;
  let previous = seed / signalPeriod;
  signalValues.push(previous);

  const multiplier = 2 / (signalPeriod + 1);
  for (let i = signalPeriod; i < macdLine.length; i += 1) {
    previous = (macdLine[i].value - previous) * multiplier + previous;
    signalValues.push(previous);
  }

  const signal: LinePoint[] = signalValues.map((value, index) => ({
    time: macdLine[index + signalPeriod - 1].time,
    value,
  }));

  const histogram = macdLine.slice(signalPeriod - 1).map((point, index) => ({
    time: point.time,
    value: point.value - signal[index].value,
  }));

  return { macd: macdLine, signal, histogram };
}

export function atr(candles: Candle[], period: number): LinePoint[] {
  const result: LinePoint[] = [];
  if (period < 1 || candles.length <= period) return result;

  const ranges: number[] = [];
  for (let i = 1; i < candles.length; i += 1) {
    const current = candles[i];
    const previous = candles[i - 1];
    const trueRange = Math.max(
      current.high - current.low,
      Math.abs(current.high - previous.close),
      Math.abs(current.low - previous.close),
    );
    ranges.push(trueRange);
  }

  let sum = 0;
  for (let i = 0; i < period; i += 1) sum += ranges[i];
  let previous = sum / period;
  result.push({ time: candles[period].time, value: previous });

  for (let i = period; i < ranges.length; i += 1) {
    previous = (previous * (period - 1) + ranges[i]) / period;
    result.push({ time: candles[i + 1].time, value: previous });
  }
  return result;
}

export function stochastic(candles: Candle[], kPeriod: number, dPeriod: number): StochasticPoints {
  const k: LinePoint[] = [];
  const d: LinePoint[] = [];
  if (kPeriod < 1 || dPeriod < 1 || candles.length < kPeriod) return { k, d };

  for (let i = kPeriod - 1; i < candles.length; i += 1) {
    let highest = -Infinity;
    let lowest = Infinity;
    for (let j = i - kPeriod + 1; j <= i; j += 1) {
      if (candles[j].high > highest) highest = candles[j].high;
      if (candles[j].low < lowest) lowest = candles[j].low;
    }
    const range = highest - lowest;
    const value = range === 0 ? 50 : ((candles[i].close - lowest) / range) * 100;
    k.push({ time: candles[i].time, value });
  }

  if (k.length < dPeriod) return { k, d: [] };

  let sum = 0;
  for (let i = 0; i < dPeriod; i += 1) sum += k[i].value;
  let previous = sum / dPeriod;
  d.push({ time: k[dPeriod - 1].time, value: previous });

  for (let i = dPeriod; i < k.length; i += 1) {
    previous = (previous * (dPeriod - 1) + k[i].value) / dPeriod;
    d.push({ time: k[i].time, value: previous });
  }
  return { k, d };
}

export function vwap(candles: Candle[]): LinePoint[] {
  const result: LinePoint[] = [];
  let cumulativePriceVolume = 0;
  let cumulativeVolume = 0;
  let session = '';

  for (const candle of candles) {
    const day = new Date(candle.time * 1000).toISOString().slice(0, 10);
    if (day !== session) {
      session = day;
      cumulativePriceVolume = 0;
      cumulativeVolume = 0;
    }

    const typical = (candle.high + candle.low + candle.close) / 3;
    const weight = candle.volume > 0 ? candle.volume : 1;
    cumulativePriceVolume += typical * weight;
    cumulativeVolume += weight;
    result.push({
      time: candle.time,
      value: cumulativeVolume > 0 ? cumulativePriceVolume / cumulativeVolume : typical,
    });
  }
  return result;
}

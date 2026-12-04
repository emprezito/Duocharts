import type {
  BacktestResult,
  Candle,
  EquityPoint,
  Side,
  Trade,
  BacktestRule,
} from '../types';

function smaAt(closes: number[], index: number, period: number): number {
  if (index + 1 < period) return NaN;
  let sum = 0;
  for (let i = index - period + 1; i <= index; i += 1) sum += closes[i];
  return sum / period;
}

export function runSmaCross(candles: Candle[], rule: BacktestRule): BacktestResult {
  const {
    fast,
    slow,
    side,
    initialCapital,
    lots,
    stopPips,
    targetPips,
    commissionPerLot,
    spreadPips,
    slippagePips,
    pipSize,
    contractSize,
    conversion,
  } = rule;

  const units = lots * contractSize;
  const closes = candles.map((candle) => candle.close);
  const trades: Trade[] = [];
  const equity: EquityPoint[] = [];

  let cash = initialCapital;
  let position:
    | null
    | { side: Side; entry: number; stop: number; target: number; time: number } = null;

  const closePosition = (rawExit: number, time: number, reason: string) => {
    if (!position) return;
    const direction = position.side === 'long' ? 1 : -1;
    const exit =
      position.side === 'long'
        ? rawExit - slippagePips * pipSize
        : rawExit + spreadPips * pipSize + slippagePips * pipSize;
    const gross = (exit - position.entry) * units * direction * conversion;
    const fees = commissionPerLot * lots;
    const pnl = gross - fees;
    const notional = Math.abs(position.entry * units * conversion);
    const pips = ((exit - position.entry) * direction) / pipSize;

    cash += pnl;
    trades.push({
      entryTime: position.time,
      exitTime: time,
      side: position.side,
      entry: position.entry,
      exit,
      lots,
      pips,
      pnl,
      pnlPct: notional > 0 ? (pnl / notional) * 100 : 0,
      reason,
    });
    position = null;
  };

  for (let i = 0; i < candles.length; i += 1) {
    const bar = candles[i];

    if (position) {
      const stopHit =
        position.side === 'long' ? bar.low <= position.stop : bar.high >= position.stop;
      const targetHit =
        position.side === 'long' ? bar.high >= position.target : bar.low <= position.target;

      if (stopHit || targetHit) {
        closePosition(
          stopHit ? position.stop : position.target,
          bar.time,
          stopHit ? 'Stop loss' : 'Take profit',
        );
      }
    }

    const unrealized = position
      ? (bar.close - position.entry) *
        units *
        (position.side === 'long' ? 1 : -1) *
        conversion
      : 0;
    equity.push({ time: bar.time, value: cash + unrealized });

    const fastNow = smaAt(closes, i, fast);
    const slowNow = smaAt(closes, i, slow);
    const prevFast = i > 0 ? smaAt(closes, i - 1, fast) : NaN;
    const prevSlow = i > 0 ? smaAt(closes, i - 1, slow) : NaN;

    if (
      !position &&
      i + 1 < candles.length &&
      Number.isFinite(prevFast) &&
      Number.isFinite(prevSlow) &&
      Number.isFinite(fastNow) &&
      Number.isFinite(slowNow)
    ) {
      const longSignal = prevFast <= prevSlow && fastNow > slowNow;
      const shortSignal = prevFast >= prevSlow && fastNow < slowNow;

      if ((longSignal && side !== 'short') || (shortSignal && side !== 'long')) {
        const next = candles[i + 1];
        const nextSide: Side = longSignal ? 'long' : 'short';
        const entry =
          nextSide === 'long'
            ? next.open + spreadPips * pipSize + slippagePips * pipSize
            : next.open - slippagePips * pipSize;
        position = {
          side: nextSide,
          entry,
          stop: entry + (nextSide === 'long' ? -stopPips : stopPips) * pipSize,
          target: entry + (nextSide === 'long' ? targetPips : -targetPips) * pipSize,
          time: next.time,
        };
      }
    }
  }

  if (position && candles.length) {
    const last = candles[candles.length - 1];
    closePosition(last.close, last.time, 'End of data');
    equity[equity.length - 1] = { time: last.time, value: cash };
  }

  let peak = initialCapital;
  let maxDrawdownPct = 0;
  for (const point of equity) {
    if (point.value > peak) peak = point.value;
    if (peak > 0) {
      maxDrawdownPct = Math.max(maxDrawdownPct, ((peak - point.value) / peak) * 100);
    }
  }

  const wins = trades.filter((trade) => trade.pnl > 0);
  const losses = trades.filter((trade) => trade.pnl < 0);
  const grossProfit = wins.reduce((sum, trade) => sum + trade.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((sum, trade) => sum + trade.pnl, 0));
  const netPnl = trades.reduce((sum, trade) => sum + trade.pnl, 0);

  return {
    trades,
    equity,
    metrics: {
      netPnl,
      returnPct: initialCapital > 0 ? (netPnl / initialCapital) * 100 : 0,
      winRate: trades.length ? (wins.length / trades.length) * 100 : 0,
      profitFactor: grossLoss ? grossProfit / grossLoss : grossProfit ? Infinity : 0,
      maxDrawdownPct,
      expectancy: trades.length ? netPnl / trades.length : 0,
      trades: trades.length,
      grossProfit,
      grossLoss,
    },
  };
}

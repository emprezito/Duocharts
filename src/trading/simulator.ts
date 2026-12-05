import type {
  Candle,
  ExitReason,
  PaperOrder,
  PaperPosition,
  PaperTrade,
  SimulationConfig,
  SimulationEvent,
  SimulationState,
} from '../types';

function entryFillPrice(base: number, side: 'long' | 'short', config: SimulationConfig): number {
  const spread = config.spreadPips * config.pipSize;
  const slip = config.slippagePips * config.pipSize;
  return side === 'long' ? base + spread + slip : base - slip;
}

function exitFillPrice(base: number, side: 'long' | 'short', config: SimulationConfig): number {
  const spread = config.spreadPips * config.pipSize;
  const slip = config.slippagePips * config.pipSize;
  return side === 'long' ? base - slip : base + spread + slip;
}

function unrealizedFor(
  position: PaperPosition,
  price: number,
  config: SimulationConfig,
): number {
  const units = position.qty * config.contractSize;
  const direction = position.side === 'long' ? 1 : -1;
  return (price - position.entry) * units * direction * config.conversion;
}

function evaluateExit(
  bar: Candle,
  position: PaperPosition,
  config: SimulationConfig,
): { price: number; reason: ExitReason } | null {
  if (position.sl !== null) {
    const hit = position.side === 'long' ? bar.low <= position.sl : bar.high >= position.sl;
    if (hit) {
      const base =
        position.side === 'long'
          ? Math.min(position.sl, bar.open)
          : Math.max(position.sl, bar.open);
      return { price: exitFillPrice(base, position.side, config), reason: 'Stop loss' };
    }
  }

  if (position.tp !== null) {
    const hit = position.side === 'long' ? bar.high >= position.tp : bar.low <= position.tp;
    if (hit) {
      const base =
        position.side === 'long'
          ? Math.max(position.tp, bar.open)
          : Math.min(position.tp, bar.open);
      return { price: exitFillPrice(base, position.side, config), reason: 'Take profit' };
    }
  }

  return null;
}

function evaluateFill(
  bar: Candle,
  order: PaperOrder,
  config: SimulationConfig,
): number | null {
  if (order.type === 'limit') {
    if (order.limitPrice === null) return null;
    if (order.side === 'long' && bar.low <= order.limitPrice) {
      const base = Math.min(order.limitPrice, bar.open);
      return entryFillPrice(base, order.side, config);
    }
    if (order.side === 'short' && bar.high >= order.limitPrice) {
      const base = Math.max(order.limitPrice, bar.open);
      return entryFillPrice(base, order.side, config);
    }
    return null;
  }

  if (order.type === 'stop' || order.type === 'stop-limit') {
    if (!order.triggered) {
      if (order.stopPrice === null) return null;
      const triggered =
        order.side === 'long' ? bar.high >= order.stopPrice : bar.low <= order.stopPrice;
      if (!triggered) return null;

      const triggerPrice =
        order.side === 'long'
          ? Math.max(order.stopPrice, bar.open)
          : Math.min(order.stopPrice, bar.open);

      if (order.type === 'stop') {
        return entryFillPrice(triggerPrice, order.side, config);
      }

      order.triggered = true;
      order.status = 'working';
      order.stopPrice = triggerPrice;
      order.limitPrice = order.limitPrice ?? triggerPrice;
      return null;
    }

    if (order.limitPrice === null) return null;
    if (order.side === 'long' && bar.low <= order.limitPrice) {
      const base = Math.min(order.limitPrice, bar.open);
      return entryFillPrice(base, order.side, config);
    }
    if (order.side === 'short' && bar.high >= order.limitPrice) {
      const base = Math.max(order.limitPrice, bar.open);
      return entryFillPrice(base, order.side, config);
    }
    return null;
  }

  return null;
}

export function runSimulation(
  candles: Candle[],
  orders: PaperOrder[],
  events: SimulationEvent[],
  config: SimulationConfig,
  cursorIndex: number,
): SimulationState {
  const end = Math.min(cursorIndex, candles.length - 1);

  const state: SimulationState = {
    positions: [],
    orders: [],
    trades: [],
    cash: config.initialCapital,
    realizedPnl: 0,
    unrealizedPnl: 0,
    equity: [],
    stats: {
      wins: 0,
      losses: 0,
      winRate: 0,
      grossProfit: 0,
      grossLoss: 0,
      profitFactor: 0,
      maxDrawdownPct: 0,
    },
  };

  if (end < 0 || candles.length === 0) return state;

  const indexByTime = new Map<number, number>();
  candles.forEach((candle, index) => indexByTime.set(candle.time, index));

  const tracked = new Map<string, PaperOrder>();
  for (const order of orders) {
    const placedAt = indexByTime.get(order.createdAt);
    if (placedAt === undefined || placedAt > end) continue;
    tracked.set(order.id, {
      ...order,
      status: order.status === 'cancelled' ? 'cancelled' : 'pending',
      triggered: false,
      fillPrice: null,
      filledAt: null,
    });
  }

  const eventsByIndex = new Map<number, SimulationEvent[]>();
  for (const event of events) {
    const at = indexByTime.get(event.time);
    if (at === undefined || at > end) continue;
    const bucket = eventsByIndex.get(at);
    if (bucket) bucket.push(event);
    else eventsByIndex.set(at, [event]);
  }

  const openPosition = (order: PaperOrder, price: number, time: number, index: number) => {
    const commission = config.commissionPerLot * order.qty;
    const position: PaperPosition = {
      id: order.id,
      orderId: order.id,
      symbol: order.symbol,
      side: order.side,
      qty: order.qty,
      entry: price,
      sl: order.sl,
      tp: order.tp,
      openedAt: time,
      openedIndex: index,
      commission,
      unrealized: 0,
    };
    state.positions.push(position);
    state.cash -= commission;
    order.status = 'filled';
    order.filledAt = time;
    order.fillPrice = price;
  };

  const closePosition = (
    position: PaperPosition,
    price: number,
    time: number,
    index: number,
    reason: ExitReason,
  ) => {
    const units = position.qty * config.contractSize;
    const direction = position.side === 'long' ? 1 : -1;
    const gross = (price - position.entry) * units * direction * config.conversion;
    const pnl = gross - position.commission;
    const pips = ((price - position.entry) * direction) / config.pipSize;

    state.cash += gross;
    state.realizedPnl += pnl;

    const trade: PaperTrade = {
      id: `${position.id}-${index}`,
      positionId: position.id,
      symbol: position.symbol,
      side: position.side,
      qty: position.qty,
      entry: position.entry,
      exit: price,
      openedAt: position.openedAt,
      closedAt: time,
      pnl,
      pips,
      reason,
    };
    state.trades.push(trade);

    if (pnl > 0) state.stats.wins += 1;
    else if (pnl < 0) state.stats.losses += 1;

    const at = state.positions.findIndex((entry) => entry.id === position.id);
    if (at >= 0) state.positions.splice(at, 1);
  };

  for (let i = 0; i <= end; i += 1) {
    const bar = candles[i];
    const barEvents = eventsByIndex.get(i) ?? [];

    for (const event of barEvents) {
      if (event.type !== 'modify') continue;
      const position = state.positions.find((entry) => entry.id === event.positionId);
      if (!position) continue;
      position.sl = event.sl;
      position.tp = event.tp;
    }

    for (const position of [...state.positions]) {
      if (position.openedIndex >= i) continue;
      const exit = evaluateExit(bar, position, config);
      if (exit) closePosition(position, exit.price, bar.time, i, exit.reason);
    }

    for (const event of barEvents) {
      if (event.type !== 'close') continue;
      const position = state.positions.find((entry) => entry.id === event.positionId);
      if (!position) continue;
      closePosition(
        position,
        exitFillPrice(bar.close, position.side, config),
        bar.time,
        i,
        'Manual close',
      );
    }

    for (const order of tracked.values()) {
      if (order.type === 'market') continue;
      if (order.createdAt >= bar.time) continue;
      if (order.status !== 'pending' && order.status !== 'working') continue;
      const price = evaluateFill(bar, order, config);
      if (price !== null) openPosition(order, price, bar.time, i);
    }

    for (const order of tracked.values()) {
      if (order.type !== 'market') continue;
      if (order.createdAt !== bar.time) continue;
      if (order.status !== 'pending') continue;
      openPosition(order, entryFillPrice(bar.close, order.side, config), bar.time, i);
    }

    let unrealized = 0;
    for (const position of state.positions) {
      position.unrealized = unrealizedFor(position, bar.close, config);
      unrealized += position.unrealized;
    }
    state.unrealizedPnl = unrealized;
    state.equity.push({ time: bar.time, value: state.cash + unrealized });
  }

  state.orders = [...tracked.values()];

  state.stats.wins = state.trades.filter((trade) => trade.pnl > 0).length;
  state.stats.losses = state.trades.filter((trade) => trade.pnl < 0).length;
  state.stats.winRate = state.trades.length
    ? (state.stats.wins / state.trades.length) * 100
    : 0;
  state.stats.grossProfit = state.trades
    .filter((trade) => trade.pnl > 0)
    .reduce((sum, trade) => sum + trade.pnl, 0);
  state.stats.grossLoss = Math.abs(
    state.trades.filter((trade) => trade.pnl < 0).reduce((sum, trade) => sum + trade.pnl, 0),
  );
  state.stats.profitFactor = state.stats.grossLoss
    ? state.stats.grossProfit / state.stats.grossLoss
    : state.stats.grossProfit
      ? Infinity
      : 0;

  let peak = config.initialCapital;
  for (const point of state.equity) {
    if (point.value > peak) peak = point.value;
    if (peak > 0) {
      state.stats.maxDrawdownPct = Math.max(
        state.stats.maxDrawdownPct,
        ((peak - point.value) / peak) * 100,
      );
    }
  }

  return state;
}

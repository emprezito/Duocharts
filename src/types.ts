export type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type Quote = {
  symbol: string;
  bid: number;
  ask: number;
  last: number;
  volume: number;
  provider: string;
  timestamp: string;
  timestamp_ms: number;
  received_at: string;
  change: number | null;
  change_percent: number | null;
};

export type Instrument = {
  symbol: string;
  description: string;
  pipSize: number;
  contractSize: number;
  digits: number;
};

export type CandleResponse = {
  symbol: string;
  timeframe: string;
  priceType: string;
  source: string;
  candles: Candle[];
  fetchedAt: string;
};

export type Side = 'long' | 'short';

export type Trade = {
  entryTime: number;
  exitTime: number;
  side: Side;
  entry: number;
  exit: number;
  lots: number;
  pips: number;
  pnl: number;
  pnlPct: number;
  reason: string;
};

export type EquityPoint = {
  time: number;
  value: number;
};

export type BacktestMetrics = {
  netPnl: number;
  returnPct: number;
  winRate: number;
  profitFactor: number;
  maxDrawdownPct: number;
  expectancy: number;
  trades: number;
  grossProfit: number;
  grossLoss: number;
};

export type BacktestResult = {
  trades: Trade[];
  equity: EquityPoint[];
  metrics: BacktestMetrics;
};

export type StrategyConfig = {
  fast: number;
  slow: number;
  side: 'both' | 'long' | 'short';
  initialCapital: number;
  lots: number;
  stopPips: number;
  targetPips: number;
  commissionPerLot: number;
  spreadPips: number;
  slippagePips: number;
};

export type BacktestRule = StrategyConfig & {
  pipSize: number;
  contractSize: number;
  conversion: number;
};

export type OrderSide = 'long' | 'short';

export type OrderType = 'market' | 'limit' | 'stop' | 'stop-limit';

export type OrderStatus = 'pending' | 'working' | 'filled' | 'cancelled';

export type PaperOrder = {
  id: string;
  symbol: string;
  side: OrderSide;
  type: OrderType;
  qty: number;
  limitPrice: number | null;
  stopPrice: number | null;
  sl: number | null;
  tp: number | null;
  status: OrderStatus;
  triggered: boolean;
  createdAt: number;
  filledAt: number | null;
  fillPrice: number | null;
};

export type PaperPosition = {
  id: string;
  orderId: string;
  symbol: string;
  side: OrderSide;
  qty: number;
  entry: number;
  sl: number | null;
  tp: number | null;
  openedAt: number;
  openedIndex: number;
  commission: number;
  unrealized: number;
};

export type ExitReason = 'Stop loss' | 'Take profit' | 'Manual close';

export type PaperTrade = {
  id: string;
  positionId: string;
  symbol: string;
  side: OrderSide;
  qty: number;
  entry: number;
  exit: number;
  openedAt: number;
  closedAt: number;
  pnl: number;
  pips: number;
  reason: ExitReason;
};

export type SimulationEvent =
  | { id: string; type: 'close'; positionId: string; time: number }
  | { id: string; type: 'modify'; positionId: string; time: number; sl: number | null; tp: number | null };

export type SimulationState = {
  positions: PaperPosition[];
  orders: PaperOrder[];
  trades: PaperTrade[];
  cash: number;
  realizedPnl: number;
  unrealizedPnl: number;
  equity: EquityPoint[];
  stats: {
    wins: number;
    losses: number;
    winRate: number;
    grossProfit: number;
    grossLoss: number;
    profitFactor: number;
    maxDrawdownPct: number;
  };
};

export type SimulationConfig = {
  symbol: string;
  pipSize: number;
  contractSize: number;
  conversion: number;
  commissionPerLot: number;
  spreadPips: number;
  slippagePips: number;
  initialCapital: number;
};

export type IndicatorSettings = {
  sma: { enabled: boolean; period: number; color: string };
  ema: { enabled: boolean; period: number; color: string };
  bollinger: { enabled: boolean; period: number; multiplier: number };
  vwap: { enabled: boolean };
  rsi: { enabled: boolean; period: number };
  macd: { enabled: boolean; fast: number; slow: number; signal: number };
  stochastic: { enabled: boolean; k: number; d: number };
  atr: { enabled: boolean; period: number };
};

export type ChartLevel = {
  id: string;
  price: number;
  color: string;
  title: string;
  style?: 'solid' | 'dashed' | 'dotted';
};

export type ChartMarker = {
  id: string;
  time: number;
  price?: number;
  position: 'aboveBar' | 'belowBar';
  shape: 'arrowUp' | 'arrowDown' | 'circle' | 'square';
  color: string;
  text: string;
};

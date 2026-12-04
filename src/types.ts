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

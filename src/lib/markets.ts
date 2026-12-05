import type { Instrument } from '../types';

export type MarketMeta = {
  symbol: string;
  name: string;
  kind: 'FX' | 'Metal' | 'Crypto';
};

export const MARKETS: MarketMeta[] = [
  { symbol: 'EURUSD', name: 'Euro / US Dollar', kind: 'FX' },
  { symbol: 'GBPUSD', name: 'British Pound / US Dollar', kind: 'FX' },
  { symbol: 'USDJPY', name: 'US Dollar / Japanese Yen', kind: 'FX' },
  { symbol: 'XAUUSD', name: 'Gold / US Dollar', kind: 'Metal' },
  { symbol: 'USDCHF', name: 'US Dollar / Swiss Franc', kind: 'FX' },
  { symbol: 'AUDUSD', name: 'Australian Dollar / US Dollar', kind: 'FX' },
  { symbol: 'EURJPY', name: 'Euro / Japanese Yen', kind: 'FX' },
  { symbol: 'GBPJPY', name: 'British Pound / Japanese Yen', kind: 'FX' },
  { symbol: 'AUDJPY', name: 'Australian Dollar / Japanese Yen', kind: 'FX' },
  { symbol: 'EURGBP', name: 'Euro / British Pound', kind: 'FX' },
  { symbol: 'EURNZD', name: 'Euro / New Zealand Dollar', kind: 'FX' },
  { symbol: 'XAGUSD', name: 'Silver / US Dollar', kind: 'Metal' },
  { symbol: 'BTCUSD', name: 'Bitcoin / US Dollar', kind: 'Crypto' },
  { symbol: 'ETHUSD', name: 'Ethereum / US Dollar', kind: 'Crypto' },
  { symbol: 'SOLUSD', name: 'Solana / US Dollar', kind: 'Crypto' },
  { symbol: 'BNBUSD', name: 'BNB / US Dollar', kind: 'Crypto' },
  { symbol: 'XRPUSD', name: 'XRP / US Dollar', kind: 'Crypto' },
  { symbol: 'LTCUSD', name: 'Litecoin / US Dollar', kind: 'Crypto' },
  { symbol: 'BCHUSD', name: 'Bitcoin Cash / US Dollar', kind: 'Crypto' },
];

export const DEFAULT_TIMEFRAMES = ['M5', 'M15', 'M30', 'H1', 'H4', 'D1', 'W1'];

function instrumentFor(market: MarketMeta): Instrument {
  const jpy = market.symbol.includes('JPY');
  const gold = market.symbol.startsWith('XAU');
  const silver = market.symbol.startsWith('XAG');
  const crypto = market.kind === 'Crypto';
  return {
    symbol: market.symbol,
    description: market.name,
    pipSize: crypto ? 0.01 : jpy ? 0.01 : gold ? 0.1 : silver ? 0.01 : 0.0001,
    contractSize: crypto ? 1 : gold ? 100 : silver ? 5000 : 100000,
    digits: crypto ? 2 : jpy ? 3 : gold ? 2 : silver ? 3 : 5,
  };
}

export const FALLBACK_INSTRUMENTS: Instrument[] = MARKETS.map(instrumentFor);

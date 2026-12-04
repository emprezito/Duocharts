import type { Quote } from '../types';

export function quoteCurrency(symbol: string): string {
  if (symbol.startsWith('XAU') || symbol.startsWith('XAG')) return 'USD';
  return symbol.slice(3, 6);
}

export function conversionFactor(symbol: string, quotes: Quote[]): number {
  const bid = (name: string) => quotes.find((quote) => quote.symbol === name)?.bid;
  const currency = quoteCurrency(symbol);

  if (currency === 'USD') return 1;
  if (currency === 'JPY') {
    const usdjpy = bid('USDJPY');
    return usdjpy ? 1 / usdjpy : 1;
  }
  if (currency === 'CHF') {
    const usdchf = bid('USDCHF');
    return usdchf ? 1 / usdchf : 1;
  }
  if (currency === 'GBP') return bid('GBPUSD') ?? 1;
  if (currency === 'NZD') {
    const eurusd = bid('EURUSD');
    const eurnzd = bid('EURNZD');
    return eurusd && eurnzd ? eurusd / eurnzd : 1;
  }
  return 1;
}

export function timeframeSeconds(timeframe: string): number {
  const map: Record<string, number> = {
    M1: 60,
    M5: 300,
    M15: 900,
    M30: 1800,
    H1: 3600,
    H4: 14400,
    D1: 86400,
    W1: 604800,
  };
  return map[timeframe] ?? 3600;
}

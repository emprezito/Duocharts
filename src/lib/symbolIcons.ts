/**
 * Data-driven symbol icons. To support a new currency or coin, add an entry to
 * the maps below and drop the matching SVG into public/flags or public/coins.
 * Every pair that uses it then gets the logo in the tabs, watchlist and the
 * TradingView symbol search.
 */
const FIAT_FLAGS: Record<string, string> = {
  USD: 'us',
  EUR: 'eu',
  GBP: 'gb',
  JPY: 'jp',
  AUD: 'au',
  CAD: 'ca',
  CHF: 'ch',
  NZD: 'nz',
  CNY: 'cn',
  HKD: 'hk',
  SGD: 'sg',
  SEK: 'se',
  NOK: 'no',
  DKK: 'dk',
  PLN: 'pl',
  MXN: 'mx',
  ZAR: 'za',
  TRY: 'tr',
  INR: 'in',
  BRL: 'br',
  KRW: 'kr',
  THB: 'th',
  CZK: 'cz',
  HUF: 'hu',
  ILS: 'il',
  CLP: 'cl',
  PHP: 'ph',
  AED: 'ae',
  SAR: 'sa',
  IDR: 'id',
  MYR: 'my',
  RON: 'ro',
  ARS: 'ar',
  RUB: 'ru',
  TWD: 'tw',
  VND: 'vn',
};

const COIN_ICONS: Record<string, string> = {
  BTC: 'btc',
  ETH: 'eth',
  SOL: 'sol',
  BNB: 'bnb',
  XRP: 'xrp',
  LTC: 'ltc',
  BCH: 'bch',
  DOGE: 'doge',
  ADA: 'ada',
  DOT: 'dot',
  LINK: 'link',
  AVAX: 'avax',
  MATIC: 'matic',
  UNI: 'uni',
  ATOM: 'atom',
  XLM: 'xlm',
  TRX: 'trx',
};

export function currencyIconUrl(code: string): string | null {
  const currency = code.toUpperCase();
  if (COIN_ICONS[currency]) return `/coins/${COIN_ICONS[currency]}.svg`;
  if (FIAT_FLAGS[currency]) return `/flags/${FIAT_FLAGS[currency]}.svg`;
  return null;
}

export function symbolLogoUrls(symbol: string): [string] | [string, string] | undefined {
  const base = currencyIconUrl(symbol.slice(0, 3));
  if (!base) return undefined;
  const quote = currencyIconUrl(symbol.slice(3, 6));
  return quote ? [base, quote] : [base];
}

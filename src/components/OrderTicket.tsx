import { useEffect, useMemo, useState } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import type { OrderSide, OrderType } from '../types';
import { formatMoney, formatNumber, formatPrice } from '../lib/format';

export type OrderDraft = {
  side: OrderSide;
  type: OrderType;
  qty: number;
  limitPrice: number | null;
  stopPrice: number | null;
  sl: number | null;
  tp: number | null;
};

export type OrderTicketProps = {
  symbol: string;
  digits: number;
  pipSize: number;
  contractSize: number;
  conversion: number;
  price: number;
  initialCapital: number;
  disabled?: boolean;
  onSubmit: (draft: OrderDraft) => void;
};

const ORDER_TYPES: { value: OrderType; label: string }[] = [
  { value: 'market', label: 'Market' },
  { value: 'limit', label: 'Limit' },
  { value: 'stop', label: 'Stop' },
  { value: 'stop-limit', label: 'Stop limit' },
];

function optionalNumber(value: string): number | null {
  if (value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function OrderTicket({
  symbol,
  digits,
  pipSize,
  contractSize,
  conversion,
  price,
  initialCapital,
  disabled = false,
  onSubmit,
}: OrderTicketProps) {
  const [side, setSide] = useState<OrderSide>('long');
  const [type, setType] = useState<OrderType>('market');
  const [qty, setQty] = useState('0.10');
  const [limitPrice, setLimitPrice] = useState('');
  const [stopPrice, setStopPrice] = useState('');
  const [sl, setSl] = useState('');
  const [tp, setTp] = useState('');

  useEffect(() => {
    setLimitPrice('');
    setStopPrice('');
    setSl('');
    setTp('');
  }, [symbol, type]);

  const size = Number(qty) || 0;
  const limit = optionalNumber(limitPrice);
  const stop = optionalNumber(stopPrice);
  const stopLoss = optionalNumber(sl);
  const takeProfit = optionalNumber(tp);

  const reference =
    type === 'limit' && limit !== null
      ? limit
      : type === 'stop' && stop !== null
        ? stop
        : type === 'stop-limit' && stop !== null
          ? stop
          : price;

  const notional = reference * size * contractSize * conversion;
  const risk = stopLoss !== null ? Math.abs(reference - stopLoss) * size * contractSize * conversion : null;
  const reward = takeProfit !== null ? Math.abs(takeProfit - reference) * size * contractSize * conversion : null;
  const riskPct = risk !== null && initialCapital > 0 ? (risk / initialCapital) * 100 : null;

  const validation = useMemo(() => {
    const errors: string[] = [];
    if (size <= 0) errors.push('Enter a position size');
    if (type === 'limit' && limit === null) errors.push('A limit price is required');
    if (type === 'stop' && stop === null) errors.push('A stop price is required');
    if (type === 'stop-limit') {
      if (stop === null) errors.push('A stop price is required');
      if (limit === null) errors.push('A limit price is required');
    }
    if (stopLoss !== null && takeProfit !== null) {
      if (side === 'long' && stopLoss >= takeProfit) {
        errors.push('Stop loss must sit below take profit');
      }
      if (side === 'short' && stopLoss <= takeProfit) {
        errors.push('Stop loss must sit above take profit');
      }
    }
    return errors;
  }, [limit, size, side, stop, stopLoss, takeProfit, type]);

  const submit = () => {
    if (disabled || validation.length) return;
    onSubmit({
      side,
      type,
      qty: size,
      limitPrice: type === 'limit' || type === 'stop-limit' ? limit : null,
      stopPrice: type === 'stop' || type === 'stop-limit' ? stop : null,
      sl: stopLoss,
      tp: takeProfit,
    });
  };

  const pipDistance = (value: number | null) =>
    value === null ? '—' : formatNumber(Math.abs(value - price) / pipSize, 1);

  return (
    <section className="panel order-ticket" aria-label="Order ticket">
      <header className="panel-head">
        <h2>Order ticket</h2>
        <span className="panel-tag">{symbol}</span>
      </header>

      <div className="side-switch" role="group" aria-label="Order side">
        <button
          type="button"
          className={`side-button is-long ${side === 'long' ? 'is-active' : ''}`}
          aria-pressed={side === 'long'}
          onClick={() => setSide('long')}
          disabled={disabled}
        >
          <TrendingUp size={14} />
          Buy
        </button>
        <button
          type="button"
          className={`side-button is-short ${side === 'short' ? 'is-active' : ''}`}
          aria-pressed={side === 'short'}
          onClick={() => setSide('short')}
          disabled={disabled}
        >
          <TrendingDown size={14} />
          Sell
        </button>
      </div>

      <label className="field">
        <span>Order type</span>
        <select value={type} onChange={(event) => setType(event.target.value as OrderType)} disabled={disabled}>
          {ORDER_TYPES.map((entry) => (
            <option key={entry.value} value={entry.value}>
              {entry.label}
            </option>
          ))}
        </select>
      </label>

      <label className="field">
        <span>Size (lots)</span>
        <input
          type="number"
          min="0.01"
          step="0.01"
          value={qty}
          onChange={(event) => setQty(event.target.value)}
          disabled={disabled}
        />
      </label>

      {type === 'limit' || type === 'stop-limit' ? (
        <label className="field">
          <span>Limit price</span>
          <input
            type="number"
            step={pipSize}
            value={limitPrice}
            placeholder={formatPrice(price, digits)}
            onChange={(event) => setLimitPrice(event.target.value)}
            disabled={disabled}
          />
        </label>
      ) : null}

      {type === 'stop' || type === 'stop-limit' ? (
        <label className="field">
          <span>Stop price</span>
          <input
            type="number"
            step={pipSize}
            value={stopPrice}
            placeholder={formatPrice(price, digits)}
            onChange={(event) => setStopPrice(event.target.value)}
            disabled={disabled}
          />
        </label>
      ) : null}

      <div className="field-row">
        <label className="field">
          <span>Stop loss</span>
          <input
            type="number"
            step={pipSize}
            value={sl}
            placeholder="Optional"
            onChange={(event) => setSl(event.target.value)}
            disabled={disabled}
          />
        </label>
        <label className="field">
          <span>Take profit</span>
          <input
            type="number"
            step={pipSize}
            value={tp}
            placeholder="Optional"
            onChange={(event) => setTp(event.target.value)}
            disabled={disabled}
          />
        </label>
      </div>

      <dl className="ticket-readout">
        <div>
          <dt>Reference</dt>
          <dd>{formatPrice(reference, digits)}</dd>
        </div>
        <div>
          <dt>Notional</dt>
          <dd>{formatMoney(notional)}</dd>
        </div>
        <div>
          <dt>Risk</dt>
          <dd>{risk === null ? '—' : formatMoney(risk)}</dd>
        </div>
        <div>
          <dt>Reward</dt>
          <dd>{reward === null ? '—' : formatMoney(reward)}</dd>
        </div>
      </dl>

      <p className="ticket-note">
        SL {pipDistance(stopLoss)} pips away · TP {pipDistance(takeProfit)} pips away
        {riskPct !== null ? ` · ${formatNumber(riskPct, 2)}% of equity at risk` : ''}
      </p>

      {validation.length ? (
        <ul className="ticket-errors">
          {validation.map((entry) => (
            <li key={entry}>{entry}</li>
          ))}
        </ul>
      ) : null}

      <button
        type="button"
        className={`button ticket-submit ${side === 'short' ? 'is-short' : 'is-long'}`}
        onClick={submit}
        disabled={disabled || validation.length > 0}
      >
        {side === 'long' ? 'Buy' : 'Sell'} {symbol}
      </button>
    </section>
  );
}

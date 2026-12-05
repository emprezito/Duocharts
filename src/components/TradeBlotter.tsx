import { useState } from 'react';
import { X } from 'lucide-react';
import type { PaperOrder, PaperPosition, PaperTrade, SimulationState } from '../types';
import { formatMoney, formatNumber, formatPrice, formatDateTime } from '../lib/format';
import { EquityChart } from './EquityChart';

export type TradeBlotterProps = {
  state: SimulationState;
  digits: number;
  pipSize: number;
  initialCapital: number;
  onClosePosition: (positionId: string) => void;
  onCancelOrder: (orderId: string) => void;
  onModifyPosition: (positionId: string, sl: number | null, tp: number | null) => void;
};

type Tab = 'positions' | 'orders' | 'history';

export function TradeBlotter({
  state,
  digits,
  pipSize,
  initialCapital,
  onClosePosition,
  onCancelOrder,
  onModifyPosition,
}: TradeBlotterProps) {
  const [tab, setTab] = useState<Tab>('positions');
  const [editing, setEditing] = useState<string | null>(null);
  const [slDraft, setSlDraft] = useState('');
  const [tpDraft, setTpDraft] = useState('');

  const pendingOrders = state.orders.filter(
    (order) => order.status === 'pending' || order.status === 'working',
  );

  const startEdit = (position: PaperPosition) => {
    setEditing(position.id);
    setSlDraft(position.sl === null ? '' : String(position.sl));
    setTpDraft(position.tp === null ? '' : String(position.tp));
  };

  const commitEdit = (position: PaperPosition) => {
    const sl = slDraft.trim() === '' ? null : Number(slDraft);
    const tp = tpDraft.trim() === '' ? null : Number(tpDraft);
    onModifyPosition(
      position.id,
      sl !== null && Number.isFinite(sl) ? sl : null,
      tp !== null && Number.isFinite(tp) ? tp : null,
    );
    setEditing(null);
  };

  return (
    <section className="panel blotter" aria-label="Positions and orders">
      <header className="panel-head">
        <h2>Blotter</h2>
        <div className="blotter-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'positions'}
            className={tab === 'positions' ? 'is-active' : ''}
            onClick={() => setTab('positions')}
          >
            Positions
            <span className="blotter-count">{state.positions.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'orders'}
            className={tab === 'orders' ? 'is-active' : ''}
            onClick={() => setTab('orders')}
          >
            Orders
            <span className="blotter-count">{pendingOrders.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'history'}
            className={tab === 'history' ? 'is-active' : ''}
            onClick={() => setTab('history')}
          >
            History
            <span className="blotter-count">{state.trades.length}</span>
          </button>
        </div>
      </header>

      <div className="blotter-stats">
        <div>
          <span>Realized</span>
          <strong className={state.realizedPnl >= 0 ? 'is-up' : 'is-down'}>
            {formatMoney(state.realizedPnl)}
          </strong>
        </div>
        <div>
          <span>Open P/L</span>
          <strong className={state.unrealizedPnl >= 0 ? 'is-up' : 'is-down'}>
            {formatMoney(state.unrealizedPnl)}
          </strong>
        </div>
        <div>
          <span>Win rate</span>
          <strong>{formatNumber(state.stats.winRate, 1)}%</strong>
        </div>
        <div>
          <span>Max DD</span>
          <strong className="is-down">{formatNumber(state.stats.maxDrawdownPct, 2)}%</strong>
        </div>
      </div>

      <EquityChart equity={state.equity} initialCapital={initialCapital} />

      {tab === 'positions' ? (
        <div className="blotter-body">
          {state.positions.length === 0 ? (
            <p className="blotter-empty">No open positions. Send an order from the ticket.</p>
          ) : (
            state.positions.map((position) => (
              <article className="blotter-row" key={position.id}>
                <header>
                  <span className={`side-chip ${position.side}`}>{position.side}</span>
                  <strong>{position.symbol}</strong>
                  <span className="blotter-qty">{formatNumber(position.qty, 2)} lots</span>
                  <span
                    className={`blotter-pnl ${position.unrealized >= 0 ? 'is-up' : 'is-down'}`}
                  >
                    {formatMoney(position.unrealized)}
                  </span>
                </header>
                <dl className="blotter-grid">
                  <div>
                    <dt>Entry</dt>
                    <dd>{formatPrice(position.entry, digits)}</dd>
                  </div>
                  <div>
                    <dt>Stop loss</dt>
                    <dd>{position.sl === null ? '—' : formatPrice(position.sl, digits)}</dd>
                  </div>
                  <div>
                    <dt>Take profit</dt>
                    <dd>{position.tp === null ? '—' : formatPrice(position.tp, digits)}</dd>
                  </div>
                  <div>
                    <dt>Opened</dt>
                    <dd>{formatDateTime(position.openedAt)}</dd>
                  </div>
                </dl>
                {editing === position.id ? (
                  <div className="blotter-edit">
                    <input
                      type="number"
                      step={pipSize}
                      value={slDraft}
                      placeholder="Stop loss"
                      aria-label="Stop loss"
                      onChange={(event) => setSlDraft(event.target.value)}
                    />
                    <input
                      type="number"
                      step={pipSize}
                      value={tpDraft}
                      placeholder="Take profit"
                      aria-label="Take profit"
                      onChange={(event) => setTpDraft(event.target.value)}
                    />
                    <button type="button" className="button button-dark button-small" onClick={() => commitEdit(position)}>
                      Save
                    </button>
                    <button type="button" className="button button-ghost button-small" onClick={() => setEditing(null)}>
                      Cancel
                    </button>
                  </div>
                ) : (
                  <div className="blotter-actions">
                    <button type="button" className="button button-ghost button-small" onClick={() => startEdit(position)}>
                      Modify
                    </button>
                    <button
                      type="button"
                      className="button button-danger button-small"
                      onClick={() => onClosePosition(position.id)}
                    >
                      Close
                    </button>
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      ) : null}

      {tab === 'orders' ? (
        <div className="blotter-body">
          {pendingOrders.length === 0 ? (
            <p className="blotter-empty">No working orders.</p>
          ) : (
            pendingOrders.map((order: PaperOrder) => (
              <article className="blotter-row" key={order.id}>
                <header>
                  <span className={`side-chip ${order.side}`}>{order.side}</span>
                  <strong>{order.symbol}</strong>
                  <span className="blotter-qty">{formatNumber(order.qty, 2)} lots</span>
                  <span className="blotter-type">{order.type}</span>
                  <button
                    type="button"
                    className="icon-button is-small"
                    aria-label="Cancel order"
                    title="Cancel order"
                    onClick={() => onCancelOrder(order.id)}
                  >
                    <X size={14} />
                  </button>
                </header>
                <dl className="blotter-grid">
                  <div>
                    <dt>Limit</dt>
                    <dd>{order.limitPrice === null ? '—' : formatPrice(order.limitPrice, digits)}</dd>
                  </div>
                  <div>
                    <dt>Stop</dt>
                    <dd>{order.stopPrice === null ? '—' : formatPrice(order.stopPrice, digits)}</dd>
                  </div>
                  <div>
                    <dt>Stop loss</dt>
                    <dd>{order.sl === null ? '—' : formatPrice(order.sl, digits)}</dd>
                  </div>
                  <div>
                    <dt>Take profit</dt>
                    <dd>{order.tp === null ? '—' : formatPrice(order.tp, digits)}</dd>
                  </div>
                </dl>
              </article>
            ))
          )}
        </div>
      ) : null}

      {tab === 'history' ? (
        <div className="blotter-body">
          {state.trades.length === 0 ? (
            <p className="blotter-empty">No closed trades yet.</p>
          ) : (
            state.trades
              .slice()
              .reverse()
              .map((trade: PaperTrade) => (
                <article className="blotter-row is-compact" key={trade.id}>
                  <header>
                    <span className={`side-chip ${trade.side}`}>{trade.side}</span>
                    <strong>{trade.symbol}</strong>
                    <span className="blotter-qty">{formatNumber(trade.qty, 2)} lots</span>
                    <span className={`blotter-pnl ${trade.pnl >= 0 ? 'is-up' : 'is-down'}`}>
                      {formatMoney(trade.pnl)}
                    </span>
                  </header>
                  <dl className="blotter-grid">
                    <div>
                      <dt>Entry</dt>
                      <dd>{formatPrice(trade.entry, digits)}</dd>
                    </div>
                    <div>
                      <dt>Exit</dt>
                      <dd>{formatPrice(trade.exit, digits)}</dd>
                    </div>
                    <div>
                      <dt>Pips</dt>
                      <dd>{formatNumber(trade.pips, 1)}</dd>
                    </div>
                    <div>
                      <dt>Reason</dt>
                      <dd>{trade.reason}</dd>
                    </div>
                  </dl>
                </article>
              ))
          )}
        </div>
      ) : null}
    </section>
  );
}

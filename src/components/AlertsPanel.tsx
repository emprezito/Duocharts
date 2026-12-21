import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Bell, Loader2, RefreshCw, Trash2, X } from 'lucide-react';
import {
  cancelAlert,
  createAlert,
  loadAlerts,
  type PriceAlert,
} from '../lib/api';
import { formatDateTime, formatPrice } from '../lib/format';
import type { Instrument } from '../types';

export type AlertsPanelProps = {
  symbol: string;
  digits: number;
  price: number;
  instruments: Instrument[];
  onClose: () => void;
};

function digitsFor(symbol: string, instruments: Instrument[], fallback: number): number {
  return instruments.find((entry) => entry.symbol === symbol)?.digits ?? fallback;
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : 'Something went wrong';
}

export function AlertsPanel({ symbol, digits, price, instruments, onClose }: AlertsPanelProps) {
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [direction, setDirection] = useState<'above' | 'below'>('above');
  const [target, setTarget] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setTarget(price ? String(Number(price.toFixed(digits))) : '');
  }, [digits, price, symbol]);

  const refresh = useCallback(() => {
    setLoading(true);
    setError('');
    loadAlerts()
      .then((rows) => setAlerts(rows))
      .catch((cause) => setError(errorMessage(cause)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = Number(target);
    if (!Number.isFinite(value) || value <= 0) {
      setError('Enter a valid target price');
      return;
    }
    setSubmitting(true);
    setError('');
    createAlert({
      symbol,
      direction,
      target_price: value,
      note: note.trim() || undefined,
    })
      .then(() => {
        setNote('');
        refresh();
      })
      .catch((cause) => setError(errorMessage(cause)))
      .finally(() => setSubmitting(false));
  };

  const cancel = (id: string) => {
    setError('');
    cancelAlert(id)
      .then(() => refresh())
      .catch((cause) => setError(errorMessage(cause)));
  };

  const minMove = 1 / 10 ** digits;

  return (
    <aside className="chart-panel" aria-label="Price alerts">
      <header className="chart-panel-head">
        <span className="chart-panel-title">
          <Bell size={15} />
          Price alerts
        </span>
        <span className="chart-panel-actions">
          <button type="button" aria-label="Refresh alerts" onClick={refresh} disabled={loading}>
            <RefreshCw size={16} className={loading ? 'spin' : ''} />
          </button>
          <button type="button" aria-label="Close alerts" onClick={onClose}>
            <X size={16} />
          </button>
        </span>
      </header>

      <form className="alert-form" onSubmit={submit}>
        <div className="alert-form-row">
          <span className="alert-symbol">{symbol}</span>
          <div className="direction-group" role="group" aria-label="Alert direction">
            <button
              type="button"
              className={direction === 'above' ? 'is-active' : ''}
              aria-pressed={direction === 'above'}
              onClick={() => setDirection('above')}
            >
              Above
            </button>
            <button
              type="button"
              className={direction === 'below' ? 'is-active' : ''}
              aria-pressed={direction === 'below'}
              onClick={() => setDirection('below')}
            >
              Below
            </button>
          </div>
        </div>

        <label className="alert-field">
          <span>Target price</span>
          <input
            type="number"
            min="0"
            step={minMove}
            value={target}
            onChange={(event) => setTarget(event.target.value)}
          />
        </label>

        <label className="alert-field">
          <span>Note (optional)</span>
          <input
            type="text"
            maxLength={280}
            value={note}
            placeholder="Breakout watch"
            onChange={(event) => setNote(event.target.value)}
          />
        </label>

        <button type="submit" className="button button-dark button-small" disabled={submitting}>
          {submitting ? <Loader2 size={14} className="spin" /> : <Bell size={15} />}
          Create alert
        </button>
      </form>

      {error ? <p className="chart-panel-error">{error}</p> : null}

      <div className="alert-list">
        {loading && !alerts.length ? (
          <p className="chart-panel-empty">
            <Loader2 size={14} className="spin" /> Loading alerts…
          </p>
        ) : null}
        {!loading && !alerts.length && !error ? (
          <p className="chart-panel-empty">No alerts yet.</p>
        ) : null}
        {alerts.map((alert) => (
          <div key={alert.id} className={`alert-item is-${alert.status}`}>
            <div className="alert-item-main">
              <strong>{alert.symbol}</strong>
              <span className={`alert-direction is-${alert.direction}`}>
                {alert.direction === 'above' ? '↑' : '↓'}{' '}
                {formatPrice(alert.target_price, digitsFor(alert.symbol, instruments, digits))}
              </span>
            </div>
            <div className="alert-item-meta">
              <span className="alert-status">{alert.status}</span>
              {alert.created_at ? (
                <span>{formatDateTime(Date.parse(alert.created_at) / 1000)} UTC</span>
              ) : null}
              {alert.status === 'active' ? (
                <button
                  type="button"
                  aria-label={`Cancel alert for ${alert.symbol}`}
                  onClick={() => cancel(alert.id)}
                >
                  <Trash2 size={14} />
                </button>
              ) : null}
            </div>
            {alert.note ? <p className="alert-note">{alert.note}</p> : null}
          </div>
        ))}
      </div>

      <footer className="chart-panel-foot">
        Alerts are evaluated by Meridian and delivered through its configured notification channel.
      </footer>
    </aside>
  );
}


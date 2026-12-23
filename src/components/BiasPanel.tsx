import { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, BellOff, Gauge, Loader2, Plus, X } from 'lucide-react';
import { loadCandles } from '../lib/api';
import {
  computeBias,
  readBiasSettings,
  writeBiasSettings,
  type BiasResult,
  type BiasSettings,
} from '../lib/bias';
import { formatPrice } from '../lib/format';
import { PairIcon } from './PairIcon';
import type { Instrument } from '../types';

export type BiasPanelProps = {
  instruments: Instrument[];
  activeSymbol: string;
  onSelectSymbol: (symbol: string) => void;
  onClose: () => void;
};

type Row = {
  bias: BiasResult | null;
  price: number | null;
  failed: boolean;
};

const REFRESH_MS = 60000;
const MAX_PAIRS = 10;

export function BiasPanel({
  instruments,
  activeSymbol,
  onSelectSymbol,
  onClose,
}: BiasPanelProps) {
  const [settings, setSettings] = useState<BiasSettings>(() => readBiasSettings());
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  const [permission, setPermission] = useState<string>(() =>
    'Notification' in window ? Notification.permission : 'unsupported',
  );
  const settingsRef = useRef(settings);
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const addButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(''), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!pickerOpen) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (pickerRef.current?.contains(target) || addButtonRef.current?.contains(target)) return;
      setPickerOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [pickerOpen]);

  const update = (patch: Partial<BiasSettings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch };
      writeBiasSettings(next);
      return next;
    });
  };

  const pairsKey = settings.pairs.join(',');

  useEffect(() => {
    if (!pairsKey) {
      setRows({});
      return undefined;
    }
    let alive = true;

    const scan = async () => {
      const symbols = pairsKey.split(',');
      const updates: Record<string, Row> = {};
      await Promise.all(
        symbols.map(async (symbol) => {
          try {
            const payload = await loadCandles(symbol, 'H1', 300);
            updates[symbol] = {
              bias: computeBias(payload.candles),
              price: payload.candles[payload.candles.length - 1]?.close ?? null,
              failed: false,
            };
          } catch {
            updates[symbol] = { bias: null, price: null, failed: true };
          }
        }),
      );
      if (!alive) return;
      setRows((current) => ({ ...current, ...updates }));

      const { last, notify } = settingsRef.current;
      const nextLast = { ...last };
      const changes: string[] = [];
      for (const [symbol, row] of Object.entries(updates)) {
        if (!row.bias) continue;
        const previous = nextLast[symbol];
        if (previous && previous !== row.bias.label) {
          changes.push(`${symbol} ${previous} → ${row.bias.label}`);
        }
        nextLast[symbol] = row.bias.label;
      }
      const hasNew = Object.entries(nextLast).some(([symbol, label]) => last[symbol] !== label);
      if (hasNew) update({ last: nextLast });

      if (changes.length) {
        setNotice(changes.join(' · '));
        if (notify && 'Notification' in window && Notification.permission === 'granted') {
          for (const change of changes) {
            try {
              new Notification('DuoChartts bias alert', { body: change });
            } catch {
              /* notifications can be blocked */
            }
          }
        }
      }
    };

    void scan();
    const timer = window.setInterval(scan, REFRESH_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [pairsKey]);

  const enableNotifications = async () => {
    if (!('Notification' in window)) {
      setNotice('This browser does not support notifications');
      return;
    }
    const result = await Notification.requestPermission();
    setPermission(result);
    update({ notify: result === 'granted' });
  };

  const available = useMemo(() => {
    const search = query.trim().toLowerCase();
    return instruments.filter((instrument) => {
      if (settings.pairs.includes(instrument.symbol)) return false;
      if (!search) return true;
      return (
        instrument.symbol.toLowerCase().includes(search) ||
        instrument.description.toLowerCase().includes(search)
      );
    });
  }, [instruments, query, settings.pairs]);

  return (
    <aside className="chart-panel" aria-label="Bias scanner">
      <header className="chart-panel-head">
        <span className="chart-panel-title">
          <Gauge size={15} />
          Bias scanner
        </span>
        <span className="chart-panel-actions">
          <button
            ref={addButtonRef}
            type="button"
            aria-label="Add pair to scanner"
            aria-expanded={pickerOpen}
            onClick={() => setPickerOpen((value) => !value)}
          >
            <Plus size={16} />
          </button>
          <button type="button" aria-label="Close bias scanner" onClick={onClose}>
            <X size={16} />
          </button>
        </span>
      </header>

      {notice ? <p className="bias-notice">{notice}</p> : null}

      <div className="bias-notify">
        {permission === 'granted' ? (
          <span className="bias-notify-state">
            <Bell size={13} /> Notifications enabled
          </span>
        ) : (
          <button type="button" className="bias-notify-button" onClick={enableNotifications}>
            <BellOff size={13} /> Enable notifications
          </button>
        )}
        <span className="bias-hint">Scans every 60s on H1</span>
      </div>

      <div ref={pickerRef}>
        {pickerOpen ? (
          <div className="watch-picker" role="dialog" aria-label="Add pairs to the bias scanner">
            <input
              className="watch-picker-search"
              type="search"
              placeholder="Search symbol…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              autoFocus
            />
            <div className="watch-picker-list">
              {available.length ? (
                available.map((instrument) => (
                  <div className="watch-picker-row" key={instrument.symbol}>
                    <PairIcon symbol={instrument.symbol} size={18} />
                    <span className="watch-picker-info">
                      <span className="watch-picker-symbol">{instrument.symbol}</span>
                      <span className="watch-picker-desc">{instrument.description}</span>
                    </span>
                    <button
                      type="button"
                      aria-label={`Add ${instrument.symbol} to scanner`}
                      disabled={settings.pairs.length >= MAX_PAIRS}
                      onClick={() => update({ pairs: [...settings.pairs, instrument.symbol] })}
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                ))
              ) : (
                <p className="chart-panel-empty">No symbols match.</p>
              )}
            </div>
          </div>
        ) : null}
      </div>

      <div className="bias-list">
        {!settings.pairs.length ? (
          <p className="chart-panel-empty">Add pairs to start scanning their bias.</p>
        ) : null}
        {settings.pairs.map((symbol) => {
          const row = rows[symbol];
          const instrument = instruments.find((entry) => entry.symbol === symbol);
          const digits = instrument?.digits ?? 2;
          return (
            <div className={`bias-item ${symbol === activeSymbol ? 'is-active' : ''}`} key={symbol}>
              <button type="button" className="bias-item-head" onClick={() => onSelectSymbol(symbol)}>
                <PairIcon symbol={symbol} size={18} />
                <span className="bias-symbol">{symbol}</span>
                {row?.bias ? (
                  <span className={`bias-chip is-${row.bias.label.toLowerCase()}`}>
                    {row.bias.label}
                  </span>
                ) : (
                  <span className="bias-chip is-pending">
                    {row?.failed ? 'No data' : <Loader2 size={11} className="spin" />}
                  </span>
                )}
                <span className="bias-price">
                  {row?.price ? formatPrice(row.price, digits) : '—'}
                </span>
              </button>
              <div className="bias-item-meta">
                <span className="bias-score">
                  Score {row?.bias ? (row.bias.score > 0 ? `+${row.bias.score}` : row.bias.score) : '—'}
                </span>
                <span className="bias-reasons">
                  {row?.bias?.reasons.length ? row.bias.reasons.join(' · ') : 'Waiting for candles…'}
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${symbol} from scanner`}
                  onClick={() =>
                    update({ pairs: settings.pairs.filter((entry) => entry !== symbol) })
                  }
                >
                  <X size={12} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <footer className="chart-panel-foot">
        Bias is a rule-based read of EMA trend, RSI momentum and short-term drift - not advice.
      </footer>
    </aside>
  );
}

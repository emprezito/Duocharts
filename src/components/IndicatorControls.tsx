import { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type { IndicatorSettings } from '../types';

export type IndicatorControlsProps = {
  settings: IndicatorSettings;
  onChange: (updater: (current: IndicatorSettings) => IndicatorSettings) => void;
};

type ToggleKey = keyof IndicatorSettings;

const OVERLAY_KEYS: { key: ToggleKey; label: string }[] = [
  { key: 'sma', label: 'SMA' },
  { key: 'ema', label: 'EMA' },
  { key: 'bollinger', label: 'Bollinger' },
  { key: 'vwap', label: 'VWAP' },
];

const PANE_KEYS: { key: ToggleKey; label: string }[] = [
  { key: 'rsi', label: 'RSI' },
  { key: 'macd', label: 'MACD' },
  { key: 'stochastic', label: 'Stoch' },
  { key: 'atr', label: 'ATR' },
];

export function IndicatorControls({ settings, onChange }: IndicatorControlsProps) {
  const [open, setOpen] = useState(false);

  const enabledCount =
    OVERLAY_KEYS.filter((entry) => settings[entry.key].enabled).length +
    PANE_KEYS.filter((entry) => settings[entry.key].enabled).length;

  const toggle = (key: ToggleKey) => {
    onChange((current) => {
      const group = current[key] as { enabled: boolean };
      return {
        ...current,
        [key]: { ...group, enabled: !group.enabled },
      } as IndicatorSettings;
    });
  };

  const setNumber = (key: ToggleKey, field: string, value: number) => {
    onChange((current) => {
      const group = current[key] as unknown as Record<string, unknown>;
      return {
        ...current,
        [key]: { ...group, [field]: value },
      } as IndicatorSettings;
    });
  };

  return (
    <div className="indicator-controls">
      <button
        type="button"
        className={`indicator-trigger ${enabledCount ? 'is-active' : ''}`}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <SlidersHorizontal size={14} />
        Indicators
        {enabledCount ? <span className="indicator-badge">{enabledCount}</span> : null}
      </button>

      {open ? (
        <div className="indicator-panel" role="group" aria-label="Indicator settings">
          <div className="indicator-group">
            <span className="indicator-group-title">Overlays</span>
            {OVERLAY_KEYS.map((entry) => {
              const group = settings[entry.key] as { enabled: boolean; period?: number };
              return (
                <div className="indicator-item" key={entry.key}>
                  <button
                    type="button"
                    className={`indicator-chip ${group.enabled ? 'is-active' : ''}`}
                    aria-pressed={group.enabled}
                    onClick={() => toggle(entry.key)}
                  >
                    {entry.label}
                  </button>
                  {entry.key === 'sma' || entry.key === 'ema' ? (
                    <input
                      type="number"
                      min="2"
                      max="400"
                      value={group.period ?? 20}
                      aria-label={`${entry.label} period`}
                      disabled={!group.enabled}
                      onChange={(event) =>
                        setNumber(entry.key, 'period', Number(event.target.value) || 1)
                      }
                    />
                  ) : null}
                  {entry.key === 'bollinger' ? (
                    <input
                      type="number"
                      min="2"
                      max="400"
                      value={group.period ?? 20}
                      aria-label="Bollinger period"
                      disabled={!group.enabled}
                      onChange={(event) =>
                        setNumber(entry.key, 'period', Number(event.target.value) || 1)
                      }
                    />
                  ) : null}
                </div>
              );
            })}
          </div>

          <div className="indicator-group">
            <span className="indicator-group-title">Panels</span>
            {PANE_KEYS.map((entry) => {
              const group = settings[entry.key] as {
                enabled: boolean;
                period?: number;
                fast?: number;
                slow?: number;
                signal?: number;
                k?: number;
                d?: number;
              };
              return (
                <div className="indicator-item" key={entry.key}>
                  <button
                    type="button"
                    className={`indicator-chip ${group.enabled ? 'is-active' : ''}`}
                    aria-pressed={group.enabled}
                    onClick={() => toggle(entry.key)}
                  >
                    {entry.label}
                  </button>
                  {entry.key === 'rsi' || entry.key === 'atr' ? (
                    <input
                      type="number"
                      min="2"
                      max="400"
                      value={group.period ?? 14}
                      aria-label={`${entry.label} period`}
                      disabled={!group.enabled}
                      onChange={(event) =>
                        setNumber(entry.key, 'period', Number(event.target.value) || 1)
                      }
                    />
                  ) : null}
                  {entry.key === 'macd' ? (
                    <>
                      <input
                        type="number"
                        min="2"
                        max="200"
                        value={group.fast ?? 12}
                        aria-label="MACD fast period"
                        disabled={!group.enabled}
                        onChange={(event) =>
                          setNumber(entry.key, 'fast', Number(event.target.value) || 1)
                        }
                      />
                      <input
                        type="number"
                        min="2"
                        max="200"
                        value={group.slow ?? 26}
                        aria-label="MACD slow period"
                        disabled={!group.enabled}
                        onChange={(event) =>
                          setNumber(entry.key, 'slow', Number(event.target.value) || 1)
                        }
                      />
                      <input
                        type="number"
                        min="2"
                        max="200"
                        value={group.signal ?? 9}
                        aria-label="MACD signal period"
                        disabled={!group.enabled}
                        onChange={(event) =>
                          setNumber(entry.key, 'signal', Number(event.target.value) || 1)
                        }
                      />
                    </>
                  ) : null}
                  {entry.key === 'stochastic' ? (
                    <>
                      <input
                        type="number"
                        min="2"
                        max="200"
                        value={group.k ?? 14}
                        aria-label="Stochastic K period"
                        disabled={!group.enabled}
                        onChange={(event) =>
                          setNumber(entry.key, 'k', Number(event.target.value) || 1)
                        }
                      />
                      <input
                        type="number"
                        min="2"
                        max="200"
                        value={group.d ?? 3}
                        aria-label="Stochastic D period"
                        disabled={!group.enabled}
                        onChange={(event) =>
                          setNumber(entry.key, 'd', Number(event.target.value) || 1)
                        }
                      />
                    </>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

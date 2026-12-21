import { useCallback, useEffect, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { MarketChart } from '../components/MarketChart';
import { PairIcon } from '../components/PairIcon';
import { loadInstruments } from '../lib/api';
import { FALLBACK_INSTRUMENTS } from '../lib/markets';
import { readScripts, writeScripts, type UserScript } from '../lib/scripts';
import type { Instrument } from '../types';

type ReplayPageProps = {
  initialSymbol?: string;
};

type ChartTab = {
  id: number;
  symbol: string;
  timeframe: string;
};

const DEFAULT_TIMEFRAME = 'H1';

let nextTabId = 1;

function createTab(symbol: string, timeframe: string): ChartTab {
  const tab = { id: nextTabId, symbol, timeframe };
  nextTabId += 1;
  return tab;
}

export function ReplayPage({ initialSymbol }: ReplayPageProps) {
  const [instruments, setInstruments] = useState<Instrument[]>(FALLBACK_INSTRUMENTS);
  const [tabs, setTabs] = useState<ChartTab[]>(() => [
    createTab(initialSymbol ?? 'EURUSD', DEFAULT_TIMEFRAME),
  ]);
  const [activeId, setActiveId] = useState<number>(() => tabs[0].id);
  const [scripts, setScripts] = useState<UserScript[]>(() => readScripts());
  const tabScrollRef = useRef<HTMLDivElement | null>(null);

  const updateScripts = useCallback((next: UserScript[]) => {
    writeScripts(next);
    setScripts(next);
  }, []);

  useEffect(() => {
    tabScrollRef.current
      ?.querySelector('.chart-tab.is-active')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeId, tabs.length]);

  useEffect(() => {
    let alive = true;
    loadInstruments()
      .then((payload) => {
        if (alive && payload.instruments.length) setInstruments(payload.instruments);
      })
      .catch(() => {
        /* the curated fallback market list keeps the terminal usable */
      });
    return () => {
      alive = false;
    };
  }, []);

  const updateTab = useCallback((id: number, patch: Partial<Omit<ChartTab, 'id'>>) => {
    setTabs((current) => current.map((tab) => (tab.id === id ? { ...tab, ...patch } : tab)));
  }, []);

  const addTab = useCallback(() => {
    const base = tabs.find((tab) => tab.id === activeId) ?? tabs[0];
    const tab = createTab(base.symbol, base.timeframe);
    setTabs((current) => [...current, tab]);
    setActiveId(tab.id);
  }, [activeId, tabs]);

  const closeTab = useCallback(
    (id: number) => {
      if (tabs.length <= 1) return;
      const index = tabs.findIndex((tab) => tab.id === id);
      if (index < 0) return;
      const next = tabs.filter((tab) => tab.id !== id);
      setTabs(next);
      if (activeId === id) setActiveId(next[Math.max(0, index - 1)].id);
    },
    [activeId, tabs],
  );

  return (
    <div className="terminal-page">
      <main className="terminal-main">
        <div className="tab-strip">
          <div className="tab-scroll" role="tablist" aria-label="Charts" ref={tabScrollRef}>
            {tabs.map((tab) => (
            <div
              key={tab.id}
              role="tab"
              tabIndex={tab.id === activeId ? 0 : -1}
              aria-selected={tab.id === activeId}
              className={`chart-tab ${tab.id === activeId ? 'is-active' : ''}`}
              onClick={() => setActiveId(tab.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  setActiveId(tab.id);
                }
              }}
            >
              <span className="chart-tab-label">
                <PairIcon symbol={tab.symbol} size={14} />
                <span className="chart-tab-text">
                  {tab.symbol} · {tab.timeframe}
                </span>
              </span>
              <button
                type="button"
                className="chart-tab-close"
                aria-label={`Close ${tab.symbol} chart`}
                onClick={(event) => {
                  event.stopPropagation();
                  closeTab(tab.id);
                }}
              >
                <X size={12} />
              </button>
            </div>
            ))}
          </div>
          <button type="button" className="tab-add" aria-label="New chart" onClick={addTab}>
            <Plus size={14} />
          </button>
        </div>

        <div className="chart-tab-content">
          {tabs.map((tab) => (
            <div
              key={tab.id}
              className="chart-tab-panel"
              role="tabpanel"
              hidden={tab.id !== activeId}
            >
              <MarketChart
                symbol={tab.symbol}
                timeframe={tab.timeframe}
                instruments={instruments}
                scripts={scripts}
                active={tab.id === activeId}
                onSymbolChange={(symbol) => updateTab(tab.id, { symbol })}
                onTimeframeChange={(timeframe) => updateTab(tab.id, { timeframe })}
                onScriptsChange={updateScripts}
              />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}

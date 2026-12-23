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
const WORKSPACE_KEY = 'noizlabs.workspace';

let nextTabId = 1;

function createTab(symbol: string, timeframe: string): ChartTab {
  const tab = { id: nextTabId, symbol, timeframe };
  nextTabId += 1;
  return tab;
}

type StoredWorkspace = {
  tabs: ChartTab[];
  activeId: number;
};

function readWorkspace(): StoredWorkspace | null {
  try {
    const raw = window.localStorage.getItem(WORKSPACE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const record = parsed as { tabs?: unknown; activeId?: unknown };
    if (!Array.isArray(record.tabs)) return null;
    const tabs = record.tabs.filter(
      (entry): entry is ChartTab =>
        Boolean(entry) &&
        typeof entry === 'object' &&
        typeof (entry as ChartTab).id === 'number' &&
        typeof (entry as ChartTab).symbol === 'string' &&
        typeof (entry as ChartTab).timeframe === 'string',
    );
    if (!tabs.length) return null;
    return {
      tabs,
      activeId: typeof record.activeId === 'number' ? record.activeId : tabs[0].id,
    };
  } catch {
    return null;
  }
}

function writeWorkspace(tabs: ChartTab[], activeId: number): void {
  try {
    window.localStorage.setItem(WORKSPACE_KEY, JSON.stringify({ tabs, activeId }));
  } catch {
    /* storage can be unavailable */
  }
}

export function ReplayPage({ initialSymbol }: ReplayPageProps) {
  const [instruments, setInstruments] = useState<Instrument[]>(FALLBACK_INSTRUMENTS);
  const [initialWorkspace] = useState<StoredWorkspace>(() => {
    const stored = readWorkspace();
    let restoredTabs = stored?.tabs ?? [];
    let restoredActive = stored?.activeId ?? null;

    if (initialSymbol) {
      const existing = restoredTabs.find((tab) => tab.symbol === initialSymbol);
      if (existing) {
        restoredActive = existing.id;
      } else {
        const tab = createTab(initialSymbol, DEFAULT_TIMEFRAME);
        restoredTabs = [...restoredTabs, tab];
        restoredActive = tab.id;
      }
    }

    if (!restoredTabs.length) {
      const tab = createTab('EURUSD', DEFAULT_TIMEFRAME);
      restoredTabs = [tab];
      restoredActive = tab.id;
    }
    if (!restoredTabs.some((tab) => tab.id === restoredActive)) {
      restoredActive = restoredTabs[0].id;
    }

    nextTabId = Math.max(nextTabId, ...restoredTabs.map((tab) => tab.id + 1));
    return { tabs: restoredTabs, activeId: restoredActive as number };
  });
  const [tabs, setTabs] = useState<ChartTab[]>(initialWorkspace.tabs);
  const [activeId, setActiveId] = useState<number>(initialWorkspace.activeId);
  const [scripts, setScripts] = useState<UserScript[]>(() => readScripts());
  const tabScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    writeWorkspace(tabs, activeId);
  }, [activeId, tabs]);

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
          <a className="terminal-brand" href="#/" aria-label="DuoChartts home">
            <img src="/brand/duochartts-emblem.png" alt="" width={24} height={24} />
          </a>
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


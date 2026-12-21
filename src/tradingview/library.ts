import type { TradingViewNamespace } from './types';

const LIBRARY_BASE = '/charting_library/';

const SCRIPT_CANDIDATES = [
  `${LIBRARY_BASE}charting_library.standalone.js`,
  `${LIBRARY_BASE}charting_library.js`,
];

const loadedScripts = new Set<string>();
let libraryPromise: Promise<TradingViewNamespace | null> | null = null;

function loadScript(src: string): Promise<boolean> {
  if (loadedScripts.has(src)) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => {
      loadedScripts.add(src);
      resolve(true);
    };
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

async function detectLibrary(): Promise<TradingViewNamespace | null> {
  if (window.TradingView?.widget) return window.TradingView;
  for (const src of SCRIPT_CANDIDATES) {
    const loaded = await loadScript(src);
    if (!loaded) continue;
    if (window.TradingView?.widget) return window.TradingView;
  }
  return null;
}

export function loadAdvancedCharts(): Promise<TradingViewNamespace | null> {
  if (!libraryPromise) libraryPromise = detectLibrary();
  return libraryPromise;
}

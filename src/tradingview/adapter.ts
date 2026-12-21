/**
 * TradingView Advanced Charts integration.
 * The licensed library is served from public/charting_library (ignored by git) and is
 * loaded at runtime. When it is not present the replay page falls back to Lightweight Charts.
 */
export type ChartIntegrationStatus = 'integrated-with-official-library';
export const chartIntegrationStatus: ChartIntegrationStatus = 'integrated-with-official-library';
export const advancedChartsSetupNotes = [
  'Use the library only under the license and access terms granted to NoizLab.',
  'Copy the licensed charting_library files into public/charting_library; never commit them.',
  'The Datafeed API adapter for replay lives in src/tradingview/datafeed.ts.',
  'The React widget wrapper lives in src/tradingview/AdvancedChart.tsx.',
  'Keep provider secrets server-side; browser datafeed endpoints should be scoped and rate-limited.',
  'Confirm public hosting, attribution, and any restrictions with TradingView.',
];

/**
 * Integration seam for TradingView Advanced Charts.
 * Once TradingView grants access, copy their library into the approved location and
 * implement the documented Datafeed API. Do not redistribute the private library.
 */
export type ChartIntegrationStatus='awaiting-official-library-access';
export const chartIntegrationStatus:ChartIntegrationStatus='awaiting-official-library-access';
export const advancedChartsSetupNotes=[
 'Use the library only under the license and access terms granted to NoizLab.',
 'Implement TradingView Datafeed API methods against the licensed market-data backend.',
 'Keep provider secrets server-side; browser datafeed endpoints should be scoped and rate-limited.',
 'Confirm public hosting, attribution, and any restrictions with TradingView.'
];

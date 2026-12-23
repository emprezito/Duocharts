export type ResolutionString = string;
export type EntityId = string;

export type Bar = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
};

export type SymbolLogoUrls = [string] | [string, string];

export type IWatchedValue<T> = {
  value(): T;
  setValue(value: T): void;
};

export type WatermarkLine = {
  text: string;
  fontSize: number;
  lineHeight: number;
  vertOffset: number;
};

export type WatermarkContentData = {
  symbolInfo: LibrarySymbolInfo;
  interval: string;
};

export type WatermarkContentProvider = (data: WatermarkContentData) => WatermarkLine[] | null;

export type IWatermarkApi = {
  color(): IWatchedValue<string>;
  visibility(): IWatchedValue<boolean>;
  tickerVisibility(): IWatchedValue<boolean>;
  intervalVisibility(): IWatchedValue<boolean>;
  descriptionVisibility(): IWatchedValue<boolean>;
  customVisibility(): IWatchedValue<boolean>;
  setContentProvider(provider: WatermarkContentProvider | null): void;
};

export type LibrarySymbolInfo = {
  name: string;
  ticker?: string;
  description: string;
  type: string;
  logo_urls?: SymbolLogoUrls;
  session: string;
  timezone: string;
  exchange: string;
  listed_exchange?: string;
  minmov: number;
  minmov2?: number;
  pricescale: number;
  has_intraday: boolean;
  has_daily?: boolean;
  has_weekly_and_monthly?: boolean;
  intraday_multipliers?: ResolutionString[];
  supported_resolutions: ResolutionString[];
  volume_precision?: number;
  data_status?: 'streaming' | 'endofday' | 'pulsed' | 'delayed_streaming';
  format?: 'price' | 'volume';
  currency_code?: string;
};

export type HistoryMetadata = {
  noData?: boolean;
  nextTime?: number;
};

export type PeriodParams = {
  from: number;
  to: number;
  countBack: number;
  firstDataRequest: boolean;
};

export type SearchSymbolResultItem = {
  symbol: string;
  description: string;
  exchange: string;
  ticker?: string;
  type: string;
  logo_urls?: SymbolLogoUrls;
};

export type DatafeedQuoteValues = {
  ch?: number;
  chp?: number;
  short_name?: string;
  exchange?: string;
  description?: string;
  lp?: number;
  ask?: number;
  bid?: number;
  spread?: number;
  open_price?: number;
  high_price?: number;
  low_price?: number;
  prev_close_price?: number;
  volume?: number;
};

export type QuoteData =
  | { s: 'ok'; n: string; v: DatafeedQuoteValues }
  | { s: 'error'; n: string; v: object };

export type QuotesCallback = (data: QuoteData[]) => void;
export type QuotesErrorCallback = (reason: string) => void;

export type IDatafeedQuotesApi = {
  getQuotes(
    symbols: string[],
    onDataCallback: QuotesCallback,
    onErrorCallback: QuotesErrorCallback,
  ): void;
  subscribeQuotes(
    symbols: string[],
    fastSymbols: string[],
    onRealtimeCallback: QuotesCallback,
    listenerGUID: string,
  ): void;
  unsubscribeQuotes(listenerGUID: string): void;
};

export type WidgetBarParams = {
  details?: boolean;
  watchlist?: boolean;
  news?: boolean;
  datawindow?: boolean;
};

export type IPineSeries = {
  get(index?: number): number;
  set(value: number): void;
  indexOf(time: number): number;
};

export type IndicatorOptions = {
  title: string;
  shortTitle: string;
  overlay: boolean;
  format: 'price' | 'volume' | 'percent';
  precision: number;
};

export type PlotOptions = {
  color: string;
  linewidth: number;
  offset: number;
  title: string;
  [key: string]: unknown;
};

export type ScriptContext = {
  open(): IPineSeries;
  high(): IPineSeries;
  low(): IPineSeries;
  close(): IPineSeries;
  volume(): IPineSeries;
  year(): number;
  na(value: number): boolean;
  series(value: number): IPineSeries;
  fill(plot1: unknown, plot2: unknown, options?: Record<string, unknown>): unknown;
  hline(price: number, options?: Record<string, unknown>): unknown;
  indicator(options: Partial<IndicatorOptions>): void;
  plot(source: IPineSeries | number, options?: Partial<PlotOptions>): unknown;
};

export type StudyScript = (ctx: ScriptContext) => void;

export type DatafeedConfiguration = {
  supported_resolutions?: ResolutionString[];
  exchanges?: { value: string; name: string; desc: string }[];
  symbols_types?: { name: string; value: string }[];
  supports_marks?: boolean;
  supports_timescale_marks?: boolean;
  supports_time?: boolean;
};

export type OnReadyCallback = (configuration: DatafeedConfiguration) => void;
export type ResolveCallback = (symbolInfo: LibrarySymbolInfo) => void;
export type DatafeedErrorCallback = (reason: string) => void;
export type HistoryCallback = (bars: Bar[], meta?: HistoryMetadata) => void;
export type RealtimeCallback = (bar: Bar) => void;
export type ResetCacheCallback = () => void;
export type SearchSymbolsCallback = (items: SearchSymbolResultItem[]) => void;

export type IBasicDataFeed = {
  onReady(callback: OnReadyCallback): void;
  searchSymbols(
    userInput: string,
    exchange: string,
    symbolType: string,
    onResultReadyCallback: SearchSymbolsCallback,
  ): void;
  resolveSymbol(
    symbolName: string,
    onSymbolResolvedCallback: ResolveCallback,
    onResolveErrorCallback: DatafeedErrorCallback,
  ): void;
  getBars(
    symbolInfo: LibrarySymbolInfo,
    resolution: ResolutionString,
    periodParams: PeriodParams,
    onHistoryCallback: HistoryCallback,
    onErrorCallback: DatafeedErrorCallback,
  ): void;
  subscribeBars(
    symbolInfo: LibrarySymbolInfo,
    resolution: ResolutionString,
    onRealtimeCallback: RealtimeCallback,
    subscriberUID: string,
    onResetCacheNeededCallback: ResetCacheCallback,
  ): void;
  unsubscribeBars(subscriberUID: string): void;
  getServerTime?(callback: (time: number) => void): void;
};

export type CrossHairMovedEventParams = {
  time?: number;
  price?: number;
};

export type MouseEventParams = {
  clientX: number;
  clientY: number;
  pageX: number;
  pageY: number;
  screenX: number;
  screenY: number;
};

export type CrossHairMovedHandler = (params: CrossHairMovedEventParams) => void;

export type ISubscription<T> = {
  subscribe(context: unknown, callback: T): void;
  unsubscribe(context: unknown, callback: T): void;
};

export type CreateShapeOptions = {
  shape?: string;
  text?: string;
  lock?: boolean;
  disableSelection?: boolean;
  disableSave?: boolean;
  disableUndo?: boolean;
  overrides?: Record<string, unknown>;
};

export type EntityInfo = {
  id: EntityId;
  name?: string;
};

export type IChartWidgetApi = {
  crossHairMoved(): ISubscription<CrossHairMovedHandler>;
  onSymbolChanged(): ISubscription<(symbol: LibrarySymbolInfo) => void>;
  onIntervalChanged(): ISubscription<(interval: ResolutionString) => void>;
  watermark(): IWatermarkApi;
  resetData(): void;
  createShape(
    point: { time?: number; price?: number; offset?: number },
    options: CreateShapeOptions,
  ): Promise<EntityId>;
  removeEntity(entityId: EntityId, options?: { disableUndo?: boolean }): void;
  getAllShapes(): EntityInfo[];
};

export type CreateTradingViewStyledButtonOptions = {
  align: 'left' | 'right';
  useTradingViewStyle: true;
  text: string;
  title?: string;
  onClick?: () => void;
};

export type IChartingLibraryWidget = {
  onChartReady(callback: () => void): void;
  chartReady?(): Promise<void>;
  headerReady(): Promise<void>;
  createButton(options: CreateTradingViewStyledButtonOptions): string;
  removeButton(buttonIdOrHtmlElement: string | HTMLElement): void;
  subscribe(event: 'mouse_up', callback: (params: MouseEventParams) => void): void;
  unsubscribe(event: 'mouse_up', callback: (params: MouseEventParams) => void): void;
  activeChart(): IChartWidgetApi;
  chart(index?: number): IChartWidgetApi;
  remove(): void;
};

export type ChartingLibraryWidgetOptions = {
  container: string | HTMLElement;
  library_path: string;
  datafeed: IBasicDataFeed;
  symbol: string;
  interval: ResolutionString;
  locale?: string;
  timezone?: string;
  autosize?: boolean;
  fullscreen?: boolean;
  theme?: string;
  debug?: boolean;
  disabled_features?: string[];
  enabled_features?: string[];
  overrides?: Record<string, unknown>;
  studies_overrides?: Record<string, unknown>;
  loading_screen?: { backgroundColor?: string; foregroundColor?: string };
  widgetbar?: WidgetBarParams;
  custom_indicators_getter?: (
    PineJS: unknown,
  ) => Promise<(StudyScript | Record<string, unknown>)[]>;
  [key: string]: unknown;
};

export type TradingViewNamespace = {
  widget: new (options: ChartingLibraryWidgetOptions) => IChartingLibraryWidget;
};

declare global {
  interface Window {
    TradingView?: TradingViewNamespace;
  }
}

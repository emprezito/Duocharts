import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Check,
  Clock3,
  Gauge,
  Play,
  Sparkles,
  Zap,
} from 'lucide-react';
import { PriceChart } from '../components/PriceChart';
import { MARKETS } from '../lib/markets';
import type { Candle } from '../types';

function buildPreviewCandles(count: number): Candle[] {
  let seed = 19;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const end = Math.floor(Date.now() / 3_600_000) * 3_600 - (count - 1) * 3_600;
  let close = 1.08124;
  const candles: Candle[] = [];

  for (let index = 0; index < count; index += 1) {
    const open = close;
    const trend = index < 58 ? -0.000018 : 0.000034;
    const wave = Math.sin(index / 8.5) * 0.00013;
    const next = open + (random() - 0.5) * 0.00108 + trend + wave;
    const high = Math.max(open, next) + random() * 0.00031;
    const low = Math.min(open, next) - random() * 0.00031;
    close = next;
    candles.push({
      time: end + index * 3_600,
      open,
      high,
      low,
      close,
      volume: 30 + random() * 120 + (index > 74 && index < 98 ? 110 : 0),
    });
  }
  return candles;
}

const PREVIEW_CANDLES = buildPreviewCandles(132);

function scrollToSection(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function Brand() {
  return (
    <a className="brand" href="#/" aria-label="NoizLabs home">
      <span className="brand-mark">
        <Zap size={16} strokeWidth={2.6} />
      </span>
      <span className="brand-name">
        Noiz<span>Labs</span>
      </span>
    </a>
  );
}

export function LandingPage() {
  return (
    <div className="landing-page">
      <header className="site-header landing-header">
        <div className="landing-container header-inner">
          <Brand />
          <nav className="landing-nav" aria-label="Main navigation">
            <button type="button" onClick={() => scrollToSection('features')}>
              Product
            </button>
            <button type="button" onClick={() => scrollToSection('how')}>
              How it works
            </button>
            <button type="button" onClick={() => scrollToSection('markets')}>
              Markets
            </button>
          </nav>
          <div className="header-actions">
            <span className="header-note">
              <span className="mini-dot" />
              Free forever
            </span>
            <a className="button button-dark button-small" href="#/replay">
              Open replay
              <ArrowUpRight size={14} />
            </a>
          </div>
        </div>
      </header>

      <main>
        <section className="hero-section">
          <div className="landing-container hero-grid">
            <div className="hero-copy">
              <span className="eyebrow">
                <Sparkles size={13} />
                Forex replay, reimagined
              </span>
              <h1>
                Replay the market.
                <br />
                <em>Find your edge.</em>
              </h1>
              <p className="hero-lede">
                A clean forex chart and a bar-by-bar replay button. That is the whole
                platform. No dashboards, no noise, no account.
              </p>
              <div className="hero-actions">
                <a className="button button-dark button-large" href="#/replay">
                  Open the replay terminal
                  <ArrowUpRight size={16} />
                </a>
                <button
                  type="button"
                  className="text-cta"
                  onClick={() => scrollToSection('features')}
                >
                  See how it works
                  <ArrowRight size={15} />
                </button>
              </div>
              <div className="hero-checks">
                <span>
                  <Check size={14} /> No sign-up
                </span>
                <span>
                  <Check size={14} /> FX, metals &amp; crypto markets
                </span>
                <span>
                  <Check size={14} /> Public and permanent
                </span>
              </div>
            </div>

            <div className="hero-preview-wrap" aria-label="Replay terminal preview">
              <div className="preview-halo" aria-hidden="true" />
              <div className="preview-window">
                <div className="preview-browser">
                  <span className="window-dots" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="preview-url">noizlabs / replay</span>
                  <span className="preview-badge">Historical</span>
                </div>
                <div className="preview-toolbar">
                  <div className="preview-market">
                    <span className="preview-symbol">EURUSD</span>
                    <span className="preview-name">Euro / US Dollar</span>
                  </div>
                  <div className="preview-timeframes" aria-hidden="true">
                    <span>M15</span>
                    <span>M30</span>
                    <span className="is-active">H1</span>
                    <span>H4</span>
                    <span>D1</span>
                  </div>
                </div>
                <div className="preview-chart">
                  <PriceChart
                    candles={PREVIEW_CANDLES}
                    digits={5}
                    symbol="EURUSD"
                    timeframe="H1"
                    fitKey="landing-preview"
                  />
                  <div className="preview-ohlc">
                    <span>
                      O <b>1.08240</b>
                    </span>
                    <span>
                      H <b>1.08318</b>
                    </span>
                    <span>
                      L <b>1.08166</b>
                    </span>
                    <span>
                      C <b>1.08296</b>
                    </span>
                    <span className="is-up">+0.05%</span>
                  </div>
                </div>
                <div className="preview-replay">
                  <span className="preview-play">
                    <Play size={14} fill="currentColor" />
                  </span>
                  <div className="preview-scrubber">
                    <span className="preview-scrubber-head">
                      <span>02 Dec 2026 · 14:00 UTC</span>
                      <span>164 / 240</span>
                    </span>
                    <span className="preview-track">
                      <i />
                    </span>
                  </div>
                  <span className="preview-speed">2×</span>
                </div>
                <div className="preview-footer">
                  <span>
                    <span className="mini-dot" />
                    Meridian FX
                  </span>
                  <span>Lightweight Charts™</span>
                </div>
              </div>
              <div className="floating-chip chip-top">
                <Gauge size={14} />
                Replay at 1×–8×
              </div>
              <div className="floating-chip chip-bottom">
                <span className="mini-dot" />
                240 bars loaded
              </div>
            </div>
          </div>

          <div className="landing-container trust-row">
            <span className="trust-label">Built for the chart</span>
            <span className="trust-item">
              <BarChart3 size={15} /> Candles, volume and OHLC
            </span>
            <span className="trust-item">
              <Clock3 size={15} /> Bar-by-bar playback
            </span>
            <span className="trust-item">
              <Zap size={15} /> Meridian FX data
            </span>
          </div>
        </section>

        <section className="feature-section" id="features">
          <div className="landing-container">
            <div className="section-heading">
              <span className="eyebrow">Only the essentials</span>
              <h2>
                One chart. Full control.
                <br />
                <em>Nothing in the way.</em>
              </h2>
              <p>
                Most research tools bury the chart under panels. NoizLabs gives the chart
                the whole room and puts time on a dial.
              </p>
            </div>

            <div className="feature-grid">
              <article className="feature-card">
                <span className="feature-icon">
                  <Play size={20} fill="currentColor" />
                </span>
                <span className="feature-index">01</span>
                <h3>Bar-by-bar replay</h3>
                <p>
                  Scrub to any moment in the loaded history, then move forward one candle
                  at a time or let it play at up to 8× speed.
                </p>
                <span className="feature-foot">Space to play · arrows to step</span>
              </article>

              <article className="feature-card">
                <span className="feature-icon">
                  <BarChart3 size={21} />
                </span>
                <span className="feature-index">02</span>
                <h3>A chart that gets out of the way</h3>
                <p>
                  Crisp candlesticks, volume, a clean crosshair and live OHLC values.
                  No strategy builder, no metric wall, no clutter.
                </p>
                <span className="feature-foot">Lightweight Charts™ by TradingView</span>
              </article>

              <article className="feature-card">
                <span className="feature-icon">
                  <Gauge size={21} />
                </span>
                <span className="feature-index">03</span>
                <h3>Open. Free. Public.</h3>
                <p>
                  Forex, metals and crypto markets, ready to replay in one click. No
                  account, no paywall and no trial clock.
                </p>
                <span className="feature-foot">Powered by Meridian FX</span>
              </article>
            </div>
          </div>
        </section>

        <section className="how-section" id="how">
          <div className="landing-container">
            <div className="how-panel">
              <div className="how-intro">
                <span className="eyebrow">The whole workflow</span>
                <h2>Three steps to a replay.</h2>
                <p>
                  Pick a market, find the moment you want to study and press play. The
                  terminal keeps everything else out of the way.
                </p>
                <a className="text-cta" href="#/replay">
                  Try it now
                  <ArrowUpRight size={15} />
                </a>
              </div>
              <div className="how-steps">
                <div className="how-step">
                  <span className="step-number">01</span>
                  <div>
                    <h3>Choose a market</h3>
                    <p>EURUSD, gold, the yen crosses and crypto — one clean market picker.</p>
                  </div>
                </div>
                <div className="how-step">
                  <span className="step-number">02</span>
                  <div>
                    <h3>Find your moment</h3>
                    <p>Drag the replay slider to any candle in the loaded history.</p>
                  </div>
                </div>
                <div className="how-step">
                  <span className="step-number">03</span>
                  <div>
                    <h3>Press play</h3>
                    <p>Reveal the next candle, step manually or let the replay run.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="markets-section" id="markets">
          <div className="landing-container">
            <div className="markets-heading">
              <div>
                <span className="eyebrow">The market list</span>
                <h2>Twelve markets. One clean workspace.</h2>
              </div>
              <a className="text-cta" href="#/replay">
                Open the terminal
                <ArrowUpRight size={15} />
              </a>
            </div>
            <div className="market-grid">
              {MARKETS.map((market) => (
                <a
                  className="market-card"
                  key={market.symbol}
                  href={`#/replay?symbol=${market.symbol}`}
                >
                  <span className="market-card-kind">{market.kind}</span>
                  <span className="market-card-symbol">{market.symbol}</span>
                  <span className="market-card-name">{market.name}</span>
                  <ArrowUpRight size={16} className="market-card-arrow" />
                </a>
              ))}
            </div>
          </div>
        </section>

        <section className="cta-section">
          <div className="landing-container">
            <div className="cta-panel">
              <div>
                <span className="cta-eyebrow">Free · Public · Permanent</span>
                <h2>
                  Your next idea starts
                  <br />
                  with a replay.
                </h2>
                <p>No account. No paywall. Just the chart and the market.</p>
              </div>
              <a className="button button-lime button-large" href="#/replay">
                Launch the terminal
                <ArrowUpRight size={17} />
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="landing-container footer-main">
          <div className="footer-brand">
            <Brand />
            <p>
              A free, public forex replay terminal.
              <br />
              Built for people who read the chart.
            </p>
          </div>
          <div className="footer-links">
            <div>
              <span>Product</span>
              <a href="#/replay">Replay terminal</a>
              <button type="button" onClick={() => scrollToSection('markets')}>
                Markets
              </button>
              <button type="button" onClick={() => scrollToSection('features')}>
                Features
              </button>
            </div>
            <div>
              <span>Data &amp; charts</span>
              <a href="https://meridianfxdata.site" target="_blank" rel="noreferrer">
                Meridian FX
              </a>
              <a
                href="https://www.tradingview.com/lightweight-charts/"
                target="_blank"
                rel="noreferrer"
              >
                Lightweight Charts™
              </a>
              <a href="/licenses/lightweight-charts.txt" target="_blank">
                Chart license
              </a>
            </div>
          </div>
        </div>
        <div className="landing-container footer-bottom">
          <span>© 2026 NoizLabs. Free forex research for everyone.</span>
          <span>Data by Meridian FX · Charts by TradingView Lightweight Charts™</span>
        </div>
        <div className="landing-container footer-disclaimer">
          Market replay is for research and education only. It is not investment advice,
          and historical prices do not guarantee future results.
        </div>
      </footer>
    </div>
  );
}

import {
  ArrowRight,
  BarChart3,
  Check,
  Code2,
  Database,
  Github,
  Globe2,
  LayoutGrid,
  Linkedin,
  Play,
  Plug,
  Shield,
  Twitter,
  Youtube,
  Zap,
} from 'lucide-react';

const FEATURES = [
  { icon: BarChart3, title: 'Advanced Charting', copy: 'Professional-grade charting tools.' },
  { icon: Zap, title: 'Backtesting & Replay', copy: 'Test and refine your strategies.' },
  { icon: LayoutGrid, title: 'Custom Workspaces', copy: 'Save layouts, watchlists and more.' },
  { icon: Code2, title: 'Developer Friendly', copy: 'Build, extend and integrate.' },
  { icon: Shield, title: 'Open Source', copy: 'MIT licensed for the community.' },
];

const PLAN_FEATURES = [
  'Advanced TradingView charting',
  '100+ indicators and every drawing tool',
  'Bar replay on every chart',
  'Tabbed multi-chart workspace',
  'Watchlist, price alerts and economic calendar',
  'Custom indicator scripts',
  'Meridian market data integration',
];

const MERIDIAN_POINTS = [
  { icon: Zap, title: 'Real-Time Data', copy: 'Live market feeds with low latency.' },
  { icon: Database, title: 'Historical Data', copy: 'Deep historical coverage.' },
  { icon: Globe2, title: 'Global Instruments', copy: 'Forex, Indices, Commodities, Stocks & more.' },
  { icon: Plug, title: 'Seamless Integration', copy: 'Connect via API and WebSocket.' },
];

function DuoChartsMark({ size = 34 }: { size?: number }) {
  return (
    <img
      className="lp-emblem"
      src="/brand/duochartts-emblem.png"
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
    />
  );
}

function MeridianMark({ size = 30 }: { size?: number }) {
  const bars = [10, 18, 26, 14, 22, 12];
  return (
    <svg width={size} height={size} viewBox="0 0 30 30" fill="none" aria-hidden="true">
      {bars.map((height, index) => (
        <rect
          key={index}
          x={index * 5}
          y={(30 - height) / 2}
          width="2.8"
          height={height}
          rx="1.4"
          fill="#1f7a52"
        />
      ))}
    </svg>
  );
}

function MonitorMockup() {
  return (
    <div className="lp-monitor" aria-hidden="true">
      <div className="lp-monitor-screen">
        <img src="/brand/terminal-preview.png" alt="" />
      </div>
      <div className="lp-monitor-stand" />
      <div className="lp-monitor-base" />
    </div>
  );
}

export function LandingPage() {
  return (
    <div className="lp-page">
      <header className="lp-header">
        <div className="lp-header-inner">
          <a className="lp-brand" href="#/" aria-label="DuoChartts home">
            <DuoChartsMark />
            <span className="lp-brand-name">DuoChartts</span>
            <span className="lp-brand-divider" />
            <MeridianMark />
            <span className="lp-brand-name">Meridian</span>
          </a>
          <nav className="lp-nav" aria-label="Main">
            <a href="#features">Products</a>
            <a href="https://meridianfxdata.site/docs" target="_blank" rel="noreferrer">
              Docs
            </a>
            <a href="https://github.com/emprezito/Noizlab-Backtesting" target="_blank" rel="noreferrer">
              Community
            </a>
            <a href="#pricing">Pricing</a>
            <a href="#meridian">About</a>
          </nav>
          <a className="lp-cta" href="#/replay">
            Get Started <ArrowRight size={15} />
          </a>
        </div>
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-hero-copy">
            <span className="lp-badge">
              <b>DuoChartts</b> • The Trading Terminal
            </span>
            <h1>
              DuoChartts
              <br />
              <em>Trade Smarter.</em>
            </h1>
            <p>
              A powerful, open-source trading terminal for analysis, strategy development and more.
            </p>
            <div className="lp-hero-actions">
              <a className="lp-button lp-button-dark" href="#/replay">
                Download for Free <ArrowRight size={16} />
              </a>
              <a className="lp-button lp-button-ghost" href="#demo">
                <span className="lp-play">
                  <Play size={11} fill="currentColor" />
                </span>
                Watch Demo
              </a>
            </div>
            <div className="lp-powered">
              <span>POWERED BY</span>
              <span className="lp-powered-logo">
                <DuoChartsMark size={22} /> DuoChartts
              </span>
              <span className="lp-powered-divider" />
              <span className="lp-powered-logo">
                <MeridianMark size={22} /> Meridian
              </span>
              <span className="lp-powered-note">Market Data Infrastructure</span>
            </div>
          </div>
          <div className="lp-hero-visual">
            <MonitorMockup />
          </div>
        </section>

        <section className="lp-features" id="features">
          {FEATURES.map(({ icon: Icon, title, copy }) => (
            <div className="lp-feature" key={title}>
              <span className="lp-feature-icon">
                <Icon size={20} />
              </span>
              <h2>{title}</h2>
              <p>{copy}</p>
            </div>
          ))}
        </section>

        <section className="lp-demo" id="demo">
          <div className="lp-demo-head">
            <h2>Watch Demo</h2>
            <p>See the terminal in action - charting, replay, watchlist and more.</p>
          </div>
          <div className="lp-demo-frame">
            <video controls playsInline preload="metadata" poster="/brand/terminal-preview.png">
              <source src="/demo.mp4" type="video/mp4" />
              <source src="/demo.webm" type="video/webm" />
            </video>
          </div>
        </section>

        <section className="lp-pricing" id="pricing">
          <div className="lp-pricing-head">
            <h2>Simple pricing</h2>
            <p>Start free. Upgrade once. Every feature is included on every plan.</p>
          </div>
          <div className="lp-pricing-grid">
            <article className="lp-plan">
              <h3>Free</h3>
              <p className="lp-plan-price">
                <strong>$0</strong>
                <span>forever</span>
              </p>
              <p className="lp-plan-copy">Everything you need to chart and study the markets.</p>
              <ul>
                {PLAN_FEATURES.map((feature) => (
                  <li key={feature}>
                    <Check size={14} />
                    {feature}
                  </li>
                ))}
              </ul>
              <a className="lp-button lp-button-ghost lp-plan-cta" href="#/replay">
                Start free
              </a>
            </article>
            <article className="lp-plan lp-plan-lifetime">
              <span className="lp-plan-badge">Lifetime</span>
              <h3>Lifetime</h3>
              <p className="lp-plan-price">
                <strong>$50</strong>
                <span>one-time payment</span>
              </p>
              <p className="lp-plan-copy">Pay once, keep every feature forever.</p>
              <ul>
                {PLAN_FEATURES.map((feature) => (
                  <li key={feature}>
                    <Check size={14} />
                    {feature}
                  </li>
                ))}
              </ul>
              <a
                className="lp-button lp-button-mint lp-plan-cta"
                href="https://meridianfxdata.site"
                target="_blank"
                rel="noreferrer"
              >
                Get lifetime access
              </a>
            </article>
          </div>
        </section>

        <section className="lp-meridian" id="meridian">
          <div className="lp-meridian-copy">
            <div className="lp-meridian-brand">
              <MeridianMark size={42} />
              <span>
                <strong>Meridian</strong>
                <small>MARKET DATA INFRASTRUCTURE</small>
              </span>
            </div>
            <h2>Reliable. Real-Time. Extensive.</h2>
            <p>
              Get access to 417+ instruments with ultra-reliable market data, designed to power
              DuoChartts and your trading applications.
            </p>
            <a
              className="lp-button lp-button-dark"
              href="https://meridianfxdata.site"
              target="_blank"
              rel="noreferrer"
            >
              Explore Meridian <ArrowRight size={16} />
            </a>
          </div>
          <div className="lp-meridian-points">
            <span className="lp-meridian-rule" aria-hidden="true" />
            {MERIDIAN_POINTS.map(({ icon: Icon, title, copy }) => (
              <div className="lp-meridian-point" key={title}>
                <Icon size={22} />
                <span>
                  <strong>{title}</strong>
                  <small>{copy}</small>
                </span>
              </div>
            ))}
            <span className="lp-meridian-map" aria-hidden="true" />
          </div>
        </section>

        <section className="lp-banner">
          <div>
            <h2>
              Build. Trade. <em>Grow.</em>
            </h2>
            <p>The complete trading ecosystem - DuoChartts and Meridian.</p>
          </div>
          <a className="lp-button lp-button-mint" href="#/replay">
            Get Started Today <ArrowRight size={16} />
          </a>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-footer-main">
          <div className="lp-footer-brand">
            <div className="lp-footer-logos">
              <span className="lp-powered-logo">
                <DuoChartsMark size={26} /> DuoChartts
              </span>
              <span className="lp-powered-divider" />
              <span className="lp-powered-logo">
                <MeridianMark size={26} /> Meridian
              </span>
            </div>
            <p>Engineering the Future of Trading.</p>
          </div>

          <div className="lp-footer-columns">
            <div>
              <h3>DuoChartts</h3>
              <a href="#/replay">Download</a>
              <a href="https://meridianfxdata.site/docs" target="_blank" rel="noreferrer">
                Documentation
              </a>
              <a href="https://github.com/emprezito/Noizlab-Backtesting" target="_blank" rel="noreferrer">
                Community
              </a>
              <a href="https://github.com/emprezito/Noizlab-Backtesting" target="_blank" rel="noreferrer">
                GitHub
              </a>
            </div>
            <div>
              <h3>Meridian</h3>
              <a href="https://meridianfxdata.site/docs" target="_blank" rel="noreferrer">
                API Documentation
              </a>
              <a href="https://meridianfxdata.site/pricing" target="_blank" rel="noreferrer">
                Pricing
              </a>
              <a href="https://meridianfxdata.site/status" target="_blank" rel="noreferrer">
                Status
              </a>
              <a href="https://meridianfxdata.site/docs/support" target="_blank" rel="noreferrer">
                Support
              </a>
            </div>
            <div>
              <h3>Company</h3>
              <a href="#meridian">About Us</a>
              <a href="https://meridianfxdata.site/docs/support" target="_blank" rel="noreferrer">
                Contact
              </a>
              <a href="#features">Careers</a>
            </div>
          </div>

          <div className="lp-footer-social">
            <a href="https://github.com/emprezito/Noizlab-Backtesting" aria-label="GitHub" target="_blank" rel="noreferrer">
              <Github size={17} />
            </a>
            <a href="https://x.com" aria-label="X" target="_blank" rel="noreferrer">
              <Twitter size={17} />
            </a>
            <a href="https://youtube.com" aria-label="YouTube" target="_blank" rel="noreferrer">
              <Youtube size={17} />
            </a>
            <a href="https://linkedin.com" aria-label="LinkedIn" target="_blank" rel="noreferrer">
              <Linkedin size={17} />
            </a>
          </div>
        </div>

        <div className="lp-footer-bottom">
          <span>© 2026 DuoChartts & Meridian. All rights reserved.</span>
          <span className="lp-footer-legal">
            <a href="#meridian">Privacy Policy</a>
            <i>|</i>
            <a href="#meridian">Terms of Service</a>
          </span>
        </div>
      </footer>
    </div>
  );
}

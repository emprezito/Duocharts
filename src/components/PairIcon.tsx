import { symbolLogoUrls } from '../lib/symbolIcons';

const MONOGRAM_COLORS: Record<string, string> = {
  XAU: '#b08a2a',
  XAG: '#8a94a0',
};

const DEFAULT_COLOR = '#5a6653';

export type PairIconProps = {
  symbol: string;
  size?: number;
};

export function PairIcon({ symbol, size = 20 }: PairIconProps) {
  const base = symbol.slice(0, 3).toUpperCase();
  const logos = symbolLogoUrls(symbol);
  const baseIcon = logos?.[0] ?? null;
  const quoteIcon = logos?.[1] ?? null;

  if (!baseIcon) {
    return (
      <span
        className="pair-icon"
        style={{
          width: size,
          height: size,
          background: MONOGRAM_COLORS[base] ?? DEFAULT_COLOR,
          fontSize: Math.max(6, Math.round(size * 0.4)),
        }}
        aria-hidden="true"
      >
        {base.slice(0, 2)}
      </span>
    );
  }

  const half = Math.max(10, Math.round(size * 0.72));
  return (
    <span className="pair-icon-stack" style={{ width: size, height: size }} aria-hidden="true">
      <img
        className="pair-icon-img is-base"
        src={baseIcon}
        alt=""
        style={{ width: half, height: half }}
      />
      {quoteIcon ? (
        <img
          className="pair-icon-img is-quote"
          src={quoteIcon}
          alt=""
          style={{ width: half, height: half }}
        />
      ) : null}
    </span>
  );
}

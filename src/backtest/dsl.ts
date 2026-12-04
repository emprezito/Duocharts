import type { StrategyConfig } from '../types';

export const defaultStrategy: StrategyConfig = {
  fast: 9,
  slow: 21,
  side: 'both',
  initialCapital: 10000,
  lots: 0.1,
  stopPips: 20,
  targetPips: 40,
  commissionPerLot: 7,
  spreadPips: 1.2,
  slippagePips: 0.2,
};

export function validateStrategy(config: StrategyConfig, candleCount: number): string[] {
  const errors: string[] = [];
  if (!Number.isInteger(config.fast) || config.fast < 2) {
    errors.push('Fast SMA must be an integer of at least 2');
  }
  if (!Number.isInteger(config.slow) || config.slow <= config.fast) {
    errors.push('Slow SMA must be an integer greater than the fast SMA');
  }
  if (candleCount > 0 && config.slow >= candleCount) {
    errors.push('Slow SMA must be shorter than the loaded candle history');
  }
  if (config.initialCapital <= 0) errors.push('Initial capital must be positive');
  if (config.lots <= 0) errors.push('Position size must be positive');
  if (config.stopPips <= 0 || config.targetPips <= 0) {
    errors.push('Stop loss and take profit must be positive');
  }
  if (config.commissionPerLot < 0) errors.push('Commission cannot be negative');
  if (config.spreadPips < 0 || config.slippagePips < 0) {
    errors.push('Spread and slippage cannot be negative');
  }
  return errors;
}

import type { StudyScript } from '../tradingview/types';

export type UserScript = {
  id: string;
  name: string;
  overlay: boolean;
  code: string;
};

const STORAGE_KEY = 'noizlabs.scripts';

export const SCRIPT_TEMPLATE = `const close = ctx.close();

let sum = 0;
for (let i = 0; i < 20; i += 1) sum += close.get(i);

ctx.plot(sum / 20, { color: '#2f6fe0', linewidth: 1, title: 'SMA 20' });`;

export function readScripts(): UserScript[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is UserScript =>
        Boolean(entry) &&
        typeof entry === 'object' &&
        typeof (entry as UserScript).id === 'string' &&
        typeof (entry as UserScript).name === 'string' &&
        typeof (entry as UserScript).code === 'string',
    );
  } catch {
    return [];
  }
}

export function writeScripts(scripts: UserScript[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(scripts));
  } catch {
    /* storage can be unavailable */
  }
}

export function newScriptId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `script-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function validateScriptCode(code: string): string | null {
  try {
    // eslint-disable-next-line no-new-func
    new Function('ctx', code);
    return null;
  } catch (cause) {
    return cause instanceof Error ? cause.message : String(cause);
  }
}

export function compileScript(script: UserScript, precision: number): StudyScript {
  const title = JSON.stringify(script.name);
  const source = [
    `ctx.indicator({ title: ${title}, shortTitle: ${title}, overlay: ${
      script.overlay ? 'true' : 'false'
    }, precision: ${precision} });`,
    'try {',
    script.code,
    '} catch (error) {',
    `  console.error('[script: ${script.name.replace(/'/g, "\\'")}]', error);`,
    '}',
  ].join('\n');
  // eslint-disable-next-line no-new-func
  return new Function('ctx', source) as StudyScript;
}

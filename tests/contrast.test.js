import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');

const channel = (value) => {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex) => {
  const n = Number.parseInt(hex.slice(1), 16);
  const r = channel((n >> 16) & 255);
  const g = channel((n >> 8) & 255);
  const b = channel(n & 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const cssVar = (name) => {
  const match = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!match) throw new Error(`Variable --${name} introuvable`);
  return match[1].toLowerCase();
};

const ruleColor = (selector, property) => {
  const block = css.match(new RegExp(`${selector}\\s*\\{([^}]+)\\}`));
  if (!block) throw new Error(`Règle ${selector} introuvable`);
  const value = block[1].match(new RegExp(`${property}:\\s*([^;]+);`));
  if (!value) throw new Error(`${property} introuvable dans ${selector}`);
  const raw = value[1].trim();
  const fromVar = raw.match(/^var\(--([a-z0-9-]+)\)$/);
  return (fromVar ? cssVar(fromVar[1]) : raw).toLowerCase();
};

describe('contrastes WCAG AA des badges', () => {
  it('blanc sur le badge « Commence ici » atteint au moins 4,5:1', () => {
    const bg = ruleColor('\\.badge-start', 'background');
    const fg = ruleColor('\\.badge-start', 'color');
    expect(fg).toBe('#fff');
    expect(contrast('#ffffff', bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('le badge vert « vérifié » atteint au moins 4,5:1', () => {
    const fg = ruleColor('\\.badge-ok', 'color');
    const bg = ruleColor('\\.badge-ok', 'background');
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('retrouve les ratios de référence des anciennes couleurs sous le seuil', () => {
    expect(contrast('#ffffff', '#ff4f81')).toBeCloseTo(3.14, 2);
    expect(contrast('#157f4f', '#e3f6ec')).toBeCloseTo(4.46, 2);
  });

  it('l’état sélectionné d’un multi-choix atteint au moins 4,5:1', () => {
    expect(contrast('#1d1530', '#efe8ff')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#ffffff', '#3b1d8f')).toBeGreaterThanOrEqual(4.5);
  });
});

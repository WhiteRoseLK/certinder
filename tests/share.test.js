import { afterEach, describe, expect, it } from 'vitest';
import { price } from '../src/format.js';
import { drawCard } from '../src/share.js';
import { certs } from './helpers.js';

const W = 1080;
const H = 1080;
const ROW_LEFT = 105;
const ROW_RIGHT = W - 105;
const MIN_GAP = 32;
const MIN_VERTICAL_GAP = 32;
const SITE_URL = 'certinder.whiterose.fr';
const DISCLAIMER = 'Prix indicatifs, à vérifier sur les sites officiels';
const job = { name: 'Ingénieur·e cloud', summary: 'Tu conçois et opères l’infrastructure cloud.' };

function installCanvas() {
  const draws = [];
  const rects = [];
  const ctx = {
    font: '16px sans-serif',
    textAlign: 'left',
    fillStyle: '',
    createLinearGradient() {
      return { addColorStop() {} };
    },
    fillRect(x, y, w, h) {
      rects.push({ x, y, w, h });
    },
    fillText(text, x, y) {
      draws.push({ text, x, y, font: this.font, align: this.textAlign, width: this.measureText(text).width });
    },
    measureText(text) {
      const size = Number(this.font.match(/(\d+(?:\.\d+)?)px/)?.[1] ?? 16);
      const bold = /\bbold\b/.test(this.font) ? 0.62 : 0.55;
      return { width: Array.from(text).length * size * bold };
    },
  };
  globalThis.document = {
    createElement() {
      return {
        width: 0,
        height: 0,
        getContext: () => ctx,
      };
    },
  };
  return { draws, ctx, rects };
}

function certRows(draws) {
  return draws.filter((d) => d.align === 'left' && d.font === 'bold 32px system-ui, sans-serif');
}

function priceDraws(draws) {
  return draws.filter((d) => d.align === 'right' && d.font === '30px system-ui, sans-serif');
}

afterEach(() => {
  delete globalThis.document;
});

describe('carte PNG partageable', () => {
  it('garde une marge visible entre chaque nom de certif et le prix', () => {
    const { draws } = installCanvas();
    for (const cert of certs) {
      draws.length = 0;
      drawCard(job, [{ cert }]);
      const [name] = certRows(draws);
      const [cost] = priceDraws(draws);
      expect(name, cert.id).toBeTruthy();
      expect(cost.text, cert.id).toBe(price(cert));
      const nameRight = name.x + name.width;
      const costLeft = cost.x - cost.width;
      expect(nameRight + MIN_GAP, `${cert.id} : « ${name.text} »`).toBeLessThanOrEqual(costLeft);
      expect(name.x, cert.id).toBe(ROW_LEFT);
      expect(cost.x, cert.id).toBe(ROW_RIGHT);
    }
  });

  it('tronque un nom trop long avec … selon la largeur mesurée du prix', () => {
    const { draws, ctx } = installCanvas();
    const long = {
      name: 'Microsoft SC-900 (Security, Compliance & Identity Fundamentals Extra Long Title)',
      priceEur: 76,
    };
    drawCard(job, [{ cert: long }]);
    const [name] = certRows(draws);
    expect(name.text.endsWith('…')).toBe(true);
    expect(name.text).not.toBe(long.name);

    ctx.font = '30px system-ui, sans-serif';
    const shortPriceRoom = ROW_RIGHT - ctx.measureText(price(long)).width - 40 - ROW_LEFT;
    ctx.font = 'bold 32px system-ui, sans-serif';
    expect(ctx.measureText(name.text).width).toBeLessThanOrEqual(shortPriceRoom);

    draws.length = 0;
    const expensive = { ...long, priceEur: 2040 };
    drawCard(job, [{ cert: expensive }]);
    const [dearName] = certRows(draws);
    expect(dearName.text.endsWith('…')).toBe(true);
    expect(dearName.text.length).toBeLessThanOrEqual(name.text.length);
  });

  it('laisse un nom court intact', () => {
    const { draws } = installCanvas();
    const cert = certs.find((c) => c.id === 'cissp');
    drawCard(job, [{ cert }]);
    expect(certRows(draws)[0].text).toBe('CISSP');
  });

  it('affiche l’URL du site en pied de carte, sans chevaucher les certifs ni le footer', () => {
    const { draws, rects } = installCanvas();
    for (const cert of certs) {
      draws.length = 0;
      rects.length = 0;
      drawCard(job, [{ cert }, { cert }, { cert }]);
      const url = draws.find((d) => d.text === SITE_URL);
      const disclaimer = draws.find((d) => d.text === DISCLAIMER);
      expect(url, cert.id).toBeTruthy();
      expect(disclaimer, cert.id).toBeTruthy();
      expect(url.align, cert.id).toBe('center');
      expect(url.x, cert.id).toBe(W / 2);
      expect(url.x - url.width / 2, cert.id).toBeGreaterThan(40);
      expect(url.x + url.width / 2, cert.id).toBeLessThan(W - 40);

      const lastRow = rects.filter((r) => r.h === 66).at(-1);
      expect(lastRow, cert.id).toBeTruthy();
      expect(url.y - (lastRow.y + lastRow.h), `${cert.id} : URL trop proche des certifs`).toBeGreaterThanOrEqual(MIN_VERTICAL_GAP);
      expect(disclaimer.y - url.y, `${cert.id} : URL trop proche du footer`).toBeGreaterThanOrEqual(MIN_VERTICAL_GAP);
      expect(disclaimer.y, cert.id).toBeLessThan(H);
      expect(url.y, cert.id).toBeLessThan(disclaimer.y);
    }
  });
});

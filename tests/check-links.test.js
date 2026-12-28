import { describe, expect, it } from 'vitest';
import { classifyResult, collectUrls } from '../scripts/check-links.mjs';
import { certs } from './helpers.js';

describe('collectUrls', () => {
  it('déduplique url et priceCheck.source, et ignore les sources null', () => {
    expect(
      collectUrls([
        { url: 'https://example.test/a', priceCheck: { source: 'https://example.test/a' } },
        { url: 'https://example.test/b', priceCheck: { source: 'https://example.test/price' } },
        { url: 'https://example.test/c', priceCheck: { source: null } },
      ]),
    ).toEqual(['https://example.test/a', 'https://example.test/b', 'https://example.test/price', 'https://example.test/c']);
  });

  it('couvre toutes les URLs du catalogue', () => {
    const urls = collectUrls(certs);
    expect(urls.length).toBeGreaterThan(50);
    expect(new Set(urls).size).toBe(urls.length);
    for (const c of certs) {
      expect(urls).toContain(c.url);
      if (c.priceCheck.source) expect(urls).toContain(c.priceCheck.source);
    }
  });
});

describe('classifyResult', () => {
  it('accepte les 2xx et 3xx', () => {
    expect(classifyResult({ status: 200 }).kind).toBe('ok');
    expect(classifyResult({ status: 301 }).kind).toBe('ok');
  });

  it('signale 403, 429 et timeout en avertissement', () => {
    expect(classifyResult({ status: 403 })).toEqual({ kind: 'warning', reason: '403' });
    expect(classifyResult({ status: 429 })).toEqual({ kind: 'warning', reason: '429' });
    expect(classifyResult({ error: 'timeout' })).toEqual({ kind: 'warning', reason: 'timeout' });
  });

  it('traite 404, 410 et 5xx comme des échecs', () => {
    expect(classifyResult({ status: 404 }).kind).toBe('error');
    expect(classifyResult({ status: 410 }).kind).toBe('error');
    expect(classifyResult({ status: 503 }).kind).toBe('error');
    expect(classifyResult({ error: 'ENOTFOUND' }).kind).toBe('error');
  });
});

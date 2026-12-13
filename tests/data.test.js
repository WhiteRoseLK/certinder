import { describe, expect, it } from 'vitest';
import { AXES } from '../src/scoring.js';
import { certsData, questions } from './helpers.js';

const certs = certsData.certs;

describe('data/certs.json', () => {
  it('a un avertissement sur les prix', () => {
    expect(certsData.pricesDisclaimer).toBeTruthy();
  });

  it('contient une soixantaine de certifs aux id uniques', () => {
    expect(certs.length).toBeGreaterThanOrEqual(55);
    expect(new Set(certs.map((c) => c.id)).size).toBe(certs.length);
  });

  it.each(certs.map((c) => [c.id, c]))('%s est valide', (_id, c) => {
    expect(c.name && c.vendor).toBeTruthy();
    expect(c.url).toMatch(/^https:\/\//);
    expect(c.priceEur).toBeGreaterThanOrEqual(0);
    expect([1, 2, 3, 4]).toContain(c.level);
    expect(c.prepWeeks).toBeGreaterThan(0);
    expect(['qcm', 'pratique', 'mixte']).toContain(c.exam.format);
    expect(c.languages.length).toBeGreaterThan(0);
    expect(Object.keys(c.axes).sort()).toEqual([...AXES].sort());
    for (const v of Object.values(c.axes)) expect(v >= 0 && v <= 1).toBe(true);
    expect(Math.max(...Object.values(c.axes))).toBeGreaterThan(0);
    if (c.priceCheck.verified) {
      expect(c.priceCheck.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(c.priceCheck.source).toMatch(/^https:\/\//);
      expect(c.priceCheck.official).toBeTruthy();
    } else {
      // Un prix non vérifié ne porte ni date ni source : il ne peut pas passer pour vérifié
      expect(c.priceCheck).toEqual({ verified: false, checkedAt: null, source: null, official: null });
    }
    for (const next of c.next) expect(certs.some((o) => o.id === next)).toBe(true);
  });

  it('ne marque jamais vérifié un total d’abonnement estimé', () => {
    for (const c of certs.filter((x) => /abonnement/i.test(x.note ?? ''))) expect(c.priceCheck.verified).toBe(false);
  });

  it('a au moins une certif par axe et une option gratuite', () => {
    for (const a of AXES) expect(certs.some((c) => c.axes[a] >= 0.8)).toBe(true);
    expect(certs.some((c) => c.priceEur === 0)).toBe(true);
  });
});

describe('data/questions.json', () => {
  it('a 14 questions avec au plus 10 réponses (lien de partage à un chiffre)', () => {
    expect(questions).toHaveLength(14);
    for (const q of questions) {
      expect(q.answers.length).toBeGreaterThanOrEqual(2);
      expect(q.answers.length).toBeLessThanOrEqual(10);
    }
  });

  it('n’utilise que des axes connus', () => {
    for (const q of questions)
      for (const a of q.answers)
        for (const axis of Object.keys(a.effects.axes ?? {})) expect(AXES).toContain(axis);
  });
});

import { describe, expect, it } from 'vitest';
import { AXES } from '../src/scoring.js';
import { certs, certsData, questions } from './helpers.js';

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
  const general = questions.filter((q) => q.phase === 'general');
  const certIds = new Set(certs.map((c) => c.id));

  it('a une banque de 80 à 100 questions aux id uniques', () => {
    expect(questions.length).toBeGreaterThanOrEqual(80);
    expect(questions.length).toBeLessThanOrEqual(100);
    expect(new Set(questions.map((q) => q.id)).size).toBe(questions.length);
  });

  it('commence par 6 à 8 questions générales', () => {
    expect(general.length).toBeGreaterThanOrEqual(6);
    expect(general.length).toBeLessThanOrEqual(8);
    expect(questions.slice(0, general.length)).toEqual(general);
  });

  it('a au plus 10 réponses par question (un chiffre dans le lien de partage)', () => {
    for (const q of questions) {
      expect(q.answers.length).toBeGreaterThanOrEqual(2);
      expect(q.answers.length).toBeLessThanOrEqual(10);
    }
  });

  it('rattache chaque question spécifique à un axe ou aux contraintes', () => {
    for (const q of questions.filter((x) => x.phase !== 'general')) expect([...AXES, 'constraint']).toContain(q.domain);
  });

  it('n’utilise que des axes et des certifs qui existent', () => {
    for (const q of questions)
      for (const a of q.answers) {
        for (const axis of Object.keys(a.effects.axes ?? {})) expect(AXES).toContain(axis);
        for (const [id, bonus] of Object.entries(a.effects.certs ?? {})) {
          expect(certIds.has(id), `${q.id} → ${id}`).toBe(true);
          expect(bonus).toBeGreaterThan(0);
        }
      }
  });

  it('rattache chaque question d’axe à des certifs qu’elle départage', () => {
    for (const q of questions.filter((x) => x.phase !== 'general' && AXES.includes(x.domain))) {
      const named = new Set(q.answers.flatMap((a) => Object.keys(a.effects.certs ?? {})));
      expect(named.size, q.id).toBeGreaterThanOrEqual(2);
    }
  });

  it('a au moins une réponse qui désigne chaque certif', () => {
    const named = new Set(questions.flatMap((q) => q.answers.flatMap((a) => Object.keys(a.effects.certs ?? {}))));
    for (const c of certs) expect(named.has(c.id), c.id).toBe(true);
  });

  it('ne parle pas de budget', () => {
    for (const q of questions) for (const a of q.answers) expect(a.effects).not.toHaveProperty('budgetMax');
  });
});

import { describe, expect, it } from 'vitest';
import {
  AXES,
  computeProfile,
  decodeAnswers,
  encodeAnswers,
  levelFactor,
  pathFor,
  dominantAxes,
  profileSummary,
  recommend,
  scoreCert,
} from '../src/scoring.js';
import { answersFrom, certsData, questions } from './helpers.js';

const certs = certsData.certs;
const ids = (result) => result.picks.map((p) => p.cert.id);

// Index des réponses dans data/questions.json
const OFFENSIVE = { film: 0, vendredi: 1, jouet: 0, vibe: 0, interlocuteur: 0, terminal: 3, cloud: 2, code: 0, mission: 0 };
const GOVERNANCE = { film: 4, vendredi: 3, jouet: 4, vibe: 5, interlocuteur: 1, terminal: 2, cloud: 1, code: 4, mission: 5 };
const CLOUD = { film: 3, vendredi: 2, jouet: 3, vibe: 3, interlocuteur: 0, terminal: 1, cloud: 0, code: 1, mission: 2 };
const BEGINNER = { situation: 0, niveau: 0 };
const EXPERT = { situation: 3, niveau: 3 };
const NO_LIMITS = { temps: 3, langue: 0, format: 2 };

describe('computeProfile', () => {
  it('normalise les axes sur 100 et met l’axe dominant à 100', () => {
    const p = computeProfile(answersFrom({ ...OFFENSIVE, ...BEGINNER, ...NO_LIMITS }), questions);
    expect(p.axes.offensive).toBe(100);
    for (const a of AXES) expect(p.axes[a]).toBeGreaterThanOrEqual(0);
    expect(p.level).toBe(1);
    expect(p.maxWeeks).toBeNull();
    expect(p).not.toHaveProperty('budgetMax');
  });

  it('lit les contraintes', () => {
    const p = computeProfile(answersFrom({ ...OFFENSIVE, ...EXPERT, temps: 0, langue: 1, format: 1 }), questions);
    expect(p).toMatchObject({ level: 4, maxWeeks: 4, lang: 'fr', format: 'pratique' });
  });
});

describe('dominantAxes / profileSummary', () => {
  it('met l’axe dominant en premier', () => {
    const p = computeProfile(answersFrom({ ...GOVERNANCE, ...NO_LIMITS }), questions);
    expect(dominantAxes(p.axes)[0]).toBe('governance');
  });

  it('résume le profil en une phrase sobre', () => {
    const axes = Object.fromEntries(AXES.map((a) => [a, 0]));
    expect(profileSummary({ ...axes, offensive: 100, cloud: 70, data: 10 })).toBe('offensif, puis cloud');
    expect(profileSummary({ ...axes, dev: 100 })).toBe('dev');
    expect(profileSummary(axes)).toBe('touche-à-tout');
  });

  it('garde au plus 3 axes', () => {
    expect(dominantAxes(Object.fromEntries(AXES.map((a) => [a, 50])))).toHaveLength(3);
  });
});

describe('levelFactor', () => {
  it('pénalise plus une certif trop dure qu’une certif trop facile', () => {
    expect(levelFactor(4, 1)).toBeLessThan(levelFactor(1, 4));
    expect(levelFactor(2, 2)).toBe(1);
  });
});

describe('recommend', () => {
  it('donne 3 certifs offensives à un pentesteur débutant, sans OSCP', () => {
    const p = computeProfile(answersFrom({ ...OFFENSIVE, ...BEGINNER, ...NO_LIMITS }), questions);
    const r = recommend(p, certs);
    expect(r.picks).toHaveLength(3);
    expect(ids(r)).toContain('ejpt');
    expect(ids(r)).not.toContain('oscp');
    for (const pick of r.picks) expect(pick.cert.axes.offensive).toBeGreaterThan(0);
  });

  it('propose l’OSCP à un pentesteur confirmé sans contrainte', () => {
    const p = computeProfile(answersFrom({ ...OFFENSIVE, ...EXPERT, ...NO_LIMITS }), questions);
    expect(ids(recommend(p, certs))).toContain('oscp');
  });

  it('respecte la langue française', () => {
    const p = computeProfile(answersFrom({ ...GOVERNANCE, ...EXPERT, temps: 3, langue: 1, format: 2 }), questions);
    const r = recommend(p, certs);
    expect(r.relaxed).toEqual([]);
    for (const { cert } of r.picks) {
      expect(cert.languages).toContain('fr');
      expect(cert.axes.governance).toBeGreaterThan(0.5);
    }
  });

  it('oriente un profil cloud débutant vers des certifs cloud d’entrée', () => {
    const p = computeProfile(answersFrom({ ...CLOUD, ...BEGINNER, ...NO_LIMITS }), questions);
    const r = recommend(p, certs);
    for (const { cert } of r.picks) {
      expect(cert.axes.cloud).toBeGreaterThan(0.5);
      expect(cert.level).toBeLessThanOrEqual(2);
    }
  });

  it('relâche les filtres et le signale quand il reste moins de 3 certifs', () => {
    const p = computeProfile(answersFrom({ ...OFFENSIVE, ...EXPERT, temps: 0, langue: 1, format: 1 }), questions);
    const r = recommend(p, certs);
    expect(r.picks).toHaveLength(3);
    expect(r.relaxed.length).toBeGreaterThan(0);
  });

  it('ne signale que les filtres réellement actifs', () => {
    const p = computeProfile(answersFrom({ ...OFFENSIVE, ...EXPERT, temps: 3, langue: 0, format: 1 }), questions);
    expect(recommend(p, certs).relaxed).not.toContain('lang');
  });

  it('ne tient pas compte du prix', () => {
    const p = computeProfile(answersFrom({ ...OFFENSIVE, ...EXPERT, ...NO_LIMITS }), questions);
    const withPrice = (eur) => certs.map((c) => ({ ...c, priceEur: eur }));
    expect(ids(recommend(p, withPrice(0)))).toEqual(ids(recommend(p, certs)));
    expect(ids(recommend(p, withPrice(5000)))).toEqual(ids(recommend(p, certs)));
    expect(scoreCert({ ...certs[0], priceEur: 0 }, p)).toBe(scoreCert({ ...certs[0], priceEur: 5000 }, p));
  });

  it('est déterministe', () => {
    const p = computeProfile(answersFrom({ ...CLOUD, ...NO_LIMITS }), questions);
    expect(ids(recommend(p, certs))).toEqual(ids(recommend(p, certs)));
  });

  it('donne des raisons et un parcours qui commence par la certif', () => {
    const p = computeProfile(answersFrom({ ...OFFENSIVE, ...BEGINNER, ...NO_LIMITS }), questions);
    for (const pick of recommend(p, certs).picks) {
      expect(pick.reasons.length).toBeGreaterThan(0);
      expect(pick.path[0]).toBe(pick.cert);
      expect(pick.match).toBeGreaterThan(0);
      expect(pick.match).toBeLessThanOrEqual(100);
    }
  });
});

describe('pathFor', () => {
  it('suit la chaîne eJPT → PNPT → OSCP', () => {
    const byId = new Map(certs.map((c) => [c.id, c]));
    expect(pathFor(byId.get('ejpt'), byId).map((c) => c.id)).toEqual(['ejpt', 'pnpt', 'oscp']);
  });
});

describe('lien de partage', () => {
  it('encode puis décode à l’identique', () => {
    const answers = answersFrom({ ...CLOUD, temps: 2, langue: 1 });
    expect(decodeAnswers(encodeAnswers(answers), questions)).toEqual(answers);
  });

  it('rejette un code invalide', () => {
    expect(decodeAnswers('abc', questions)).toBeNull();
    expect(decodeAnswers('9'.repeat(questions.length), questions)).toBeNull();
    expect(decodeAnswers('0'.repeat(questions.length - 1), questions)).toBeNull();
    expect(decodeAnswers(undefined, questions)).toBeNull();
  });
});

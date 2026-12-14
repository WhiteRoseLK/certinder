import { describe, expect, it } from 'vitest';
import {
  AXES,
  computeProfile,
  decodeAnswers,
  dominantAxes,
  encodeAnswers,
  levelFactor,
  pathFor,
  profileSummary,
  recommend,
  scoreCert,
} from '../src/scoring.js';
import { answersFrom, certs, questions, questionsById } from './helpers.js';

const ids = (result) => result.picks.map((p) => p.cert.id);
const profileOf = (choices) => computeProfile(answersFrom(choices), questionsById);

// Index des réponses dans data/questions.json (phase générale)
const OFFENSIVE = { verbe: 0, mission: 0, vendredi: 1, jouet: 0 };
const GOVERNANCE = { verbe: 6, mission: 7, vendredi: 5, jouet: 5 };
const CLOUD = { verbe: 4, mission: 2, vendredi: 2, jouet: 3 };
const BEGINNER = { situation: 0, niveau: 0 };
const EXPERT = { situation: 3, niveau: 3 };
const NO_LIMITS = { temps: 3, langue: 0, format: 2 };

describe('computeProfile', () => {
  it('normalise les axes sur 100 et met l’axe dominant à 100', () => {
    const p = profileOf({ ...OFFENSIVE, ...BEGINNER, ...NO_LIMITS });
    expect(p.axes.offensive).toBe(100);
    for (const a of AXES) expect(p.axes[a]).toBeGreaterThanOrEqual(0);
    expect(p.level).toBe(1);
    expect(p.maxWeeks).toBeNull();
    expect(p).not.toHaveProperty('budgetMax');
  });

  it('lit les contraintes', () => {
    const p = profileOf({ ...OFFENSIVE, ...EXPERT, temps: 0, langue: 1, format: 1 });
    expect(p).toMatchObject({ level: 4, maxWeeks: 4, lang: 'fr', format: 'pratique' });
  });

  it('cumule les bonus d’affinité par certif', () => {
    const p = profileOf({ ...OFFENSIVE, 'off-plateforme': 0, 'off-progression': 2 });
    expect(p.certBonus['htb-cpts']).toBeCloseTo(0.7);
  });

  it('ignore une réponse inconnue', () => {
    expect(computeProfile([{ q: 'nope', a: 0 }], questionsById).axes.offensive).toBe(0);
  });
});

describe('dominantAxes / profileSummary', () => {
  it('met l’axe dominant en premier', () => {
    expect(dominantAxes(profileOf({ ...GOVERNANCE, ...NO_LIMITS }).axes)[0]).toBe('governance');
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

describe('scoreCert', () => {
  it('donne l’avantage à la certif désignée par une réponse spécifique', () => {
    const base = profileOf({ ...OFFENSIVE, ...EXPERT, ...NO_LIMITS });
    const withBonus = profileOf({ ...OFFENSIVE, ...EXPERT, ...NO_LIMITS, 'off-c2': 0 });
    const crto = certs.find((c) => c.id === 'crto');
    expect(scoreCert(crto, withBonus)).toBeGreaterThan(scoreCert(crto, base));
  });

  it('reste entre 0 et 1, bonus plafonné compris', () => {
    const p = { ...profileOf({ ...OFFENSIVE, ...BEGINNER }), certBonus: { ejpt: 99 } };
    const ejpt = certs.find((c) => c.id === 'ejpt');
    expect(scoreCert(ejpt, p)).toBeLessThanOrEqual(1);
    expect(scoreCert(ejpt, p)).toBeGreaterThan(0);
  });
});

describe('recommend', () => {
  it('donne 3 certifs offensives à un pentesteur débutant, sans OSCP', () => {
    const r = recommend(profileOf({ ...OFFENSIVE, ...BEGINNER, ...NO_LIMITS }), certs);
    expect(r.picks).toHaveLength(3);
    expect(ids(r)).toContain('ejpt');
    expect(ids(r)).not.toContain('oscp');
    for (const pick of r.picks) expect(pick.cert.axes.offensive).toBeGreaterThan(0);
  });

  it('propose l’OSCP à un pentesteur confirmé qui vise la référence', () => {
    const r = recommend(profileOf({ ...OFFENSIVE, ...EXPERT, ...NO_LIMITS, 'off-progression': 1 }), certs);
    expect(ids(r)[0]).toBe('oscp');
  });

  it('respecte la langue française', () => {
    const r = recommend(profileOf({ ...GOVERNANCE, ...EXPERT, temps: 3, langue: 1, format: 2 }), certs);
    expect(r.relaxed).toEqual([]);
    for (const { cert } of r.picks) {
      expect(cert.languages).toContain('fr');
      expect(cert.axes.governance).toBeGreaterThan(0.5);
    }
  });

  it('oriente un profil cloud débutant vers des certifs cloud d’entrée', () => {
    for (const { cert } of recommend(profileOf({ ...CLOUD, ...BEGINNER, ...NO_LIMITS }), certs).picks) {
      expect(cert.axes.cloud).toBeGreaterThan(0.5);
      expect(cert.level).toBeLessThanOrEqual(2);
    }
  });

  it('relâche les filtres et le signale quand rien ne colle', () => {
    const r = recommend(profileOf({ ...OFFENSIVE, ...EXPERT, temps: 0, langue: 1, format: 1 }), certs);
    expect(r.picks).toHaveLength(3);
    expect(r.relaxed.length).toBeGreaterThan(0);
  });

  it('ne signale que les filtres réellement actifs', () => {
    const r = recommend(profileOf({ ...OFFENSIVE, ...EXPERT, temps: 3, langue: 0, format: 1 }), certs);
    expect(r.relaxed).not.toContain('lang');
  });

  it('est déterministe', () => {
    const p = profileOf({ ...CLOUD, ...NO_LIMITS });
    expect(ids(recommend(p, certs))).toEqual(ids(recommend(p, certs)));
  });

  it('ne tient pas compte du prix', () => {
    const p = profileOf({ ...OFFENSIVE, ...EXPERT, ...NO_LIMITS });
    const withPrice = (eur) => certs.map((c) => ({ ...c, priceEur: eur }));
    expect(ids(recommend(p, withPrice(0)))).toEqual(ids(recommend(p, certs)));
    expect(ids(recommend(p, withPrice(5000)))).toEqual(ids(recommend(p, certs)));
  });

  it('donne des raisons et un parcours qui commence par la certif', () => {
    for (const pick of recommend(profileOf({ ...OFFENSIVE, ...BEGINNER, ...NO_LIMITS }), certs).picks) {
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
  it('encode puis décode à l’identique, dans l’ordre', () => {
    const answers = answersFrom({ ...CLOUD, ...BEGINNER, 'cloud-k8s': 2, 'gov-mix': 1 });
    const code = encodeAnswers(answers, questions);
    expect(code).toMatch(/^[0-9a-z]+$/);
    expect(decodeAnswers(code, questions)).toEqual(answers);
  });

  it('rejette un code invalide', () => {
    expect(decodeAnswers('', questions)).toBeNull();
    expect(decodeAnswers('0102', questions)).toBeNull(); // longueur pas multiple de 3
    expect(decodeAnswers('zz0', questions)).toBeNull(); // question inexistante
    expect(decodeAnswers('009', questions)).toBeNull(); // réponse hors limites
    expect(decodeAnswers('000000', questions)).toBeNull(); // question en double
    expect(decodeAnswers('01020304010310', questions)).toBeNull(); // ancien lien v0
    expect(decodeAnswers(undefined, questions)).toBeNull();
  });
});

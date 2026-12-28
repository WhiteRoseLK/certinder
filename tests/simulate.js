// Fonctions de simulation du quiz, partagées par le script CLI et les tests.
import { isMulti } from '../src/adaptive.js';
import { jobs } from './helpers.js';

/** Générateur pseudo-aléatoire déterministe (mulberry32). */
export function rng(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fait passer le quiz en choisissant chaque réponse avec `choose(question, answers)`. */
export function play(quiz, choose) {
  const answers = [];
  for (let q = quiz.next(answers); q; q = quiz.next(answers)) answers.push({ q: q.id, a: choose(q, answers) });
  return answers;
}

const pickIndex = (random, n) => Math.floor(random() * n);

const pickOneOrTwo = (indexes, random) => {
  if (!indexes.length) return null;
  if (indexes.length === 1 || random() < 0.45) return [indexes[Math.floor(random() * indexes.length)]];
  const first = indexes[Math.floor(random() * indexes.length)];
  const rest = indexes.filter((i) => i !== first);
  return [first, rest[Math.floor(random() * rest.length)]].sort((a, b) => a - b);
};

/** Joueur au hasard : profil incohérent. Sur un multi-choix, il coche parfois 2 réponses. */
export const randomPlayer = (random) => (q) => {
  const n = q.answers.length;
  if (!isMulti(q)) return pickIndex(random, n);
  if (random() < 0.5) return [pickIndex(random, n)];
  const a = pickIndex(random, n);
  let b = pickIndex(random, n - 1);
  if (b >= a) b += 1;
  return [a, b].sort((x, y) => x - y);
};

/**
 * Joueur qui vise un métier : il choisit une réponse qui cite ce métier quand il y en a une (au hasard
 * parmi elles), sinon une réponse au hasard. Avec `noise`, une part de ses réponses est tirée au hasard.
 * Sur un multi-choix, il peut cocher 2 réponses de son métier.
 */
export const jobPlayer = (job, random, noise = 0) => (q) => {
  const n = q.answers.length;
  if (q.kind !== 'job' || random() < noise) return isMulti(q) && random() < 0.5 ? randomPlayer(random)(q) : pickIndex(random, n);
  const mine = q.answers.map((x, i) => (x.jobs.includes(job) ? i : -1)).filter((i) => i >= 0);
  if (isMulti(q) && mine.length) return pickOneOrTwo(mine, random);
  return mine.length ? mine[Math.floor(random() * mine.length)] : pickIndex(random, n);
};

/** Paires de métiers proches utilisées pour mesurer les profils mixtes. */
export const MIXED_PAIRS = [
  ['soc-analyst', 'incident-responder'],
  ['cloud', 'devops'],
  ['grc', 'auditor'],
];

/**
 * Joueur mixte : il alterne entre deux métiers proches. Sur une question qui cite l'un des deux, il
 * choisit une réponse de ce métier (au hasard s'il faut trancher entre les deux).
 */
export const mixedPlayer = (jobA, jobB, random) => (q) => {
  const n = q.answers.length;
  if (q.kind !== 'job') return Math.floor(random() * n);
  const of = (job) => q.answers.map((x, i) => (x.jobs.includes(job) ? i : -1)).filter((i) => i >= 0);
  const a = of(jobA);
  const b = of(jobB);
  if (isMulti(q) && a.length && b.length) {
    const ia = a[Math.floor(random() * a.length)];
    const ib = b[Math.floor(random() * b.length)];
    return ia === ib ? [ia] : [ia, ib].sort((x, y) => x - y);
  }
  const pickA = random() < 0.5;
  if (isMulti(q)) {
    if (pickA && a.length) return pickOneOrTwo(a, random);
    if (!pickA && b.length) return pickOneOrTwo(b, random);
    if (a.length) return pickOneOrTwo(a, random);
    if (b.length) return pickOneOrTwo(b, random);
    return randomPlayer(random)(q);
  }
  if (pickA && a.length) return a[Math.floor(random() * a.length)];
  if (!pickA && b.length) return b[Math.floor(random() * b.length)];
  if (a.length) return a[Math.floor(random() * a.length)];
  if (b.length) return b[Math.floor(random() * b.length)];
  return Math.floor(random() * n);
};

export const quantiles = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const at = (p) => s[Math.floor((s.length - 1) * p)];
  return { min: s[0], median: at(0.5), p90: at(0.9), max: s.at(-1) };
};

/** Statistiques de simulation, graines fixes. */
export function simulate(quiz, { perJob = 50, noise = 0.2, randoms = 200 } = {}) {
  const coherent = { lengths: [], found: 0, total: 0 };
  const noisy = { lengths: [], top1: 0, top2: 0, total: 0, missedBy: {} };
  jobs.forEach((job, j) => {
    for (let s = 0; s < perJob; s += 1) {
      const clean = play(quiz, jobPlayer(job.id, rng(1000 * j + s)));
      coherent.lengths.push(clean.length);
      coherent.total += 1;
      if (quiz.ranking(clean)[0].job.id === job.id) coherent.found += 1;

      const answers = play(quiz, jobPlayer(job.id, rng(500000 + 1000 * j + s), noise));
      const rank = quiz.ranking(answers).findIndex((x) => x.job.id === job.id);
      noisy.lengths.push(answers.length);
      noisy.total += 1;
      if (rank === 0) noisy.top1 += 1;
      else noisy.missedBy[job.id] = (noisy.missedBy[job.id] ?? 0) + 1;
      if (rank <= 1) noisy.top2 += 1;
    }
  });
  const random = { lengths: [], alternatives: 0 };
  for (let s = 0; s < randoms; s += 1) {
    const answers = play(quiz, randomPlayer(rng(9000 + s)));
    random.lengths.push(answers.length);
    if (quiz.result(answers).alternative) random.alternatives += 1;
  }
  const mixed = { pairs: {}, alternatives: 0, relevant: 0, overconfident: 0, total: 0, lengths: [] };
  MIXED_PAIRS.forEach(([jobA, jobB], p) => {
    const stats = { alternatives: 0, relevant: 0, overconfident: 0, total: 0 };
    for (let s = 0; s < perJob; s += 1) {
      const answers = play(quiz, mixedPlayer(jobA, jobB, rng(700000 + 1000 * p + s)));
      const result = quiz.result(answers);
      const ids = new Set([result.job.id, result.alternative?.job.id]);
      stats.total += 1;
      mixed.total += 1;
      mixed.lengths.push(answers.length);
      if (result.alternative) {
        stats.alternatives += 1;
        mixed.alternatives += 1;
      }
      if (ids.has(jobA) && ids.has(jobB)) {
        stats.relevant += 1;
        mixed.relevant += 1;
      }
      if (result.p >= 0.9 && !result.alternative) {
        stats.overconfident += 1;
        mixed.overconfident += 1;
      }
    }
    mixed.pairs[`${jobA}/${jobB}`] = stats;
  });
  return { coherent, noisy, random, mixed, quantiles };
}

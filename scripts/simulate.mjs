// Simulation du quiz : métier retrouvé et longueur du quiz, pour des joueurs cohérents, bruités ou aléatoires.
// Usage : node scripts/simulate.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createQuiz } from '../src/adaptive.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
export const questions = load('questions.json');
export const jobs = load('jobs.json').jobs;
export const certs = load('certs.json').certs;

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

/** Joueur au hasard : profil incohérent. */
export const randomPlayer = (random) => (q) => Math.floor(random() * q.answers.length);

/**
 * Joueur qui vise un métier : il choisit une réponse qui cite ce métier quand il y en a une (au hasard
 * parmi elles), sinon une réponse au hasard. Avec `noise`, une part de ses réponses est tirée au hasard.
 */
export const jobPlayer = (job, random, noise = 0) => (q) => {
  const n = q.answers.length;
  if (q.kind !== 'job' || random() < noise) return Math.floor(random() * n);
  const mine = q.answers.map((x, i) => (x.jobs.includes(job) ? i : -1)).filter((i) => i >= 0);
  return mine.length ? mine[Math.floor(random() * mine.length)] : Math.floor(random() * n);
};

const quantiles = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const at = (p) => s[Math.floor((s.length - 1) * p)];
  return { min: s[0], median: at(0.5), p90: at(0.9), max: s.at(-1) };
};
const fmt = ({ min, median, p90, max }) => `min ${min}, médiane ${median}, p90 ${p90}, max ${max}`;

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
  return { coherent, noisy, random, quantiles };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const quiz = createQuiz(questions, jobs);
  const noise = 0.2;
  const { coherent, noisy, random } = simulate(quiz, { noise });
  const pct = (x, n) => `${((100 * x) / n).toFixed(1)} %`;
  console.log(`${jobs.length} métiers, ${quiz.jobQuestions.length} questions métier`);
  console.log(`Joueurs cohérents (${coherent.total}) : métier retrouvé ${pct(coherent.found, coherent.total)} ; longueur ${fmt(quantiles(coherent.lengths))}`);
  console.log(
    `Joueurs bruités, ${noise * 100} % de hasard (${noisy.total}) : n°1 ${pct(noisy.top1, noisy.total)}, top 2 ${pct(noisy.top2, noisy.total)} ; longueur ${fmt(quantiles(noisy.lengths))}`,
  );
  if (Object.keys(noisy.missedBy).length) console.log('  ratés par métier :', JSON.stringify(noisy.missedBy));
  console.log(`Joueurs aléatoires (${random.lengths.length}) : longueur ${fmt(quantiles(random.lengths))} ; alternative affichée ${pct(random.alternatives, random.lengths.length)}`);
}

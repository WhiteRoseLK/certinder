// Simulation du quiz adaptatif : longueur des quiz pour des profils aléatoires, et certifs atteignables.
// Usage : node scripts/simulate.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { MAX_QUESTIONS, createQuiz } from '../src/adaptive.js';
import { rankCerts } from '../src/scoring.js';

const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
export const questions = load('questions.json');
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

/** Comparaison lexicographique de deux tuples de nombres. */
const lexLess = (x, y) => {
  for (let i = 0; i < x.length; i += 1) if (x[i] !== y[i]) return x[i] < y[i];
  return false;
};

/**
 * Joueur « glouton » qui répond toujours ce qui sert le mieux `target` : ne pas l'exclure par un filtre,
 * puis maximiser son score, puis son écart avec la meilleure autre certif.
 */
export function greedyFor(quiz, target, random = null, epsilon = 0) {
  const cert = certs.find((c) => c.id === target);
  return (question, answers) => {
    // Contraintes : la réponse la plus permissive, et le format d'examen de la certif visée.
    if (question.domain === 'constraint') {
      const wanted = cert.exam.format === 'mixte' ? 'any' : cert.exam.format;
      const i = question.answers.findIndex(({ effects: e }) => e.maxWeeks === null || e.lang === 'any' || e.format === wanted);
      if (i !== -1) return i;
    }
    if (random && random() < epsilon) return Math.floor(random() * question.answers.length);
    let best = 0;
    let bestKey = null;
    question.answers.forEach((_, a) => {
      const { pool } = rankCerts(quiz.profileOf([...answers, { q: question.id, a }]), certs);
      const rank = pool.findIndex((x) => x.cert.id === target);
      const mine = rank === -1 ? 0 : pool[rank].score;
      const other = pool.find((x) => x.cert.id !== target)?.score ?? 0;
      const key = [rank === -1 ? 1 : 0, -mine, -(mine - other)];
      if (!bestKey || lexLess(key, bestKey)) {
        bestKey = key;
        best = a;
      }
    });
    return best;
  };
}

/**
 * Cherche un jeu de réponses qui met `target` en tête : joueur glouton, puis glouton avec une part
 * de hasard (graines fixes) pour sortir des impasses. Renvoie les réponses, ou null.
 */
export function findWinningAnswers(quiz, target, tries = 60) {
  for (let i = 0; i <= tries; i += 1) {
    const answers = i === 0 ? play(quiz, greedyFor(quiz, target)) : play(quiz, greedyFor(quiz, target, rng(i), 0.25));
    if (rankCerts(quiz.profileOf(answers), certs).pool[0].cert.id === target) return answers;
  }
  return null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const quiz = createQuiz(questions, certs);
  const random = rng(42);
  const lengths = [];
  for (let i = 0; i < 200; i += 1) lengths.push(play(quiz, (q) => Math.floor(random() * q.answers.length)).length);
  lengths.sort((a, b) => a - b);
  const pct = (p) => lengths[Math.floor((lengths.length - 1) * p)];
  console.log(`200 profils aléatoires : min ${lengths[0]}, médiane ${pct(0.5)}, p90 ${pct(0.9)}, max ${lengths.at(-1)}`);
  console.log(`arrêts au maximum (${MAX_QUESTIONS}) : ${lengths.filter((l) => l >= MAX_QUESTIONS).length}`);

  const coherent = certs.map((c) => play(quiz, greedyFor(quiz, c.id)).length).sort((a, b) => a - b);
  console.log(
    `${certs.length} profils cohérents (une certif visée) : min ${coherent[0]}, médiane ${coherent[Math.floor(coherent.length / 2)]}, max ${coherent.at(-1)}`,
  );
  const missed = certs.filter((cert) => !findWinningAnswers(quiz, cert.id)).map((c) => c.id);
  console.log(`certifs atteignables en n°1 : ${certs.length - missed.length}/${certs.length}`);
  for (const m of missed) console.log('  manquée :', m);
}

// Simulation du quiz : métier retrouvé et longueur du quiz, pour des joueurs cohérents, bruités ou aléatoires.
// Usage : node scripts/simulate.mjs
import { createQuiz } from '../src/adaptive.js';
import { jobs, questions } from '../tests/helpers.js';
import { quantiles, simulate } from '../tests/simulate.js';

const fmt = ({ min, median, p90, max }) => `min ${min}, médiane ${median}, p90 ${p90}, max ${max}`;

const quiz = createQuiz(questions, jobs);
const noise = 0.2;
const { coherent, noisy, random, mixed } = simulate(quiz, { noise });
const pct = (x, n) => `${((100 * x) / n).toFixed(1)} %`;
console.log(`${jobs.length} métiers, ${quiz.jobQuestions.length} questions métier`);
console.log(`Joueurs cohérents (${coherent.total}) : métier retrouvé ${pct(coherent.found, coherent.total)} ; longueur ${fmt(quantiles(coherent.lengths))}`);
console.log(
  `Joueurs bruités, ${noise * 100} % de hasard (${noisy.total}) : n°1 ${pct(noisy.top1, noisy.total)}, top 2 ${pct(noisy.top2, noisy.total)} ; longueur ${fmt(quantiles(noisy.lengths))}`,
);
if (Object.keys(noisy.missedBy).length) console.log('  ratés par métier :', JSON.stringify(noisy.missedBy));
console.log(`Joueurs aléatoires (${random.lengths.length}) : longueur ${fmt(quantiles(random.lengths))} ; alternative affichée ${pct(random.alternatives, random.lengths.length)}`);
console.log(
  `Profils mixtes (${mixed.total}) : alternative ${pct(mixed.alternatives, mixed.total)}, paire retrouvée ${pct(mixed.relevant, mixed.total)}, trop tranché ${pct(mixed.overconfident, mixed.total)} ; longueur ${fmt(quantiles(mixed.lengths))}`,
);
for (const [pair, stats] of Object.entries(mixed.pairs)) {
  console.log(`  ${pair} : alternative ${pct(stats.alternatives, stats.total)}, paire ${pct(stats.relevant, stats.total)}, trop tranché ${pct(stats.overconfident, stats.total)}`);
}
console.log(
  `Choix multiple : ${quiz.jobQuestions.filter((q) => q.maxChoices === 2).length} questions d'affinité autorisent jusqu'à 2 réponses ; les joueurs simulés s'en servent, y compris les profils mixtes qui cochent un métier de chaque côté.`,
);

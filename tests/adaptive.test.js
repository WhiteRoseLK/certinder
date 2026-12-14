import { describe, expect, it } from 'vitest';
import { AXES, TOP, rankCerts } from '../src/scoring.js';
import { DOMAIN_MIN, MAX_QUESTIONS, MIN_QUESTIONS, NET_MARGIN, STABLE_ANSWERS, createQuiz } from '../src/adaptive.js';
import { findWinningAnswers, play, rng } from '../scripts/simulate.mjs';
import { certs, questions } from './helpers.js';

const quiz = createQuiz(questions, certs);
const randomPlayer = (seed) => {
  const random = rng(seed);
  return (q) => Math.floor(random() * q.answers.length);
};

describe('quiz adaptatif', () => {
  it('pose d’abord les questions générales, dans l’ordre', () => {
    const answers = play(quiz, () => 0);
    expect(answers.slice(0, quiz.general.length).map((x) => x.q)).toEqual(quiz.general.map((q) => q.id));
  });

  it('est déterministe : deux parties identiques posent les mêmes questions', () => {
    const first = play(createQuiz(questions, certs), randomPlayer(7));
    const second = play(createQuiz(questions, certs), randomPlayer(7));
    expect(second).toEqual(first);
  });

  it('ne repose jamais une question et ne touche pas aux domaines écartés', () => {
    for (let seed = 1; seed <= 100; seed += 1) {
      const answers = [];
      const choose = randomPlayer(seed);
      for (let q = quiz.next(answers); q; q = quiz.next(answers)) {
        expect(answers.some((x) => x.q === q.id)).toBe(false);
        if (answers.length >= quiz.general.length && AXES.includes(q.domain)) {
          // Domaines figés à la fin de la phase générale
          const afterGeneral = quiz.profileOf(answers.slice(0, quiz.general.length));
          expect(afterGeneral.axes[q.domain]).toBeGreaterThanOrEqual(DOMAIN_MIN);
        }
        answers.push({ q: q.id, a: choose(q) });
      }
    }
  });

  it('dure entre 15 et 30 questions, sans s’arrêter presque toujours à 15 (200 profils simulés)', () => {
    const lengths = Array.from({ length: 200 }, (_, i) => play(quiz, randomPlayer(1000 + i)).length).sort((a, b) => a - b);
    expect(lengths[0]).toBeGreaterThanOrEqual(MIN_QUESTIONS);
    expect(lengths.at(-1)).toBeLessThanOrEqual(MAX_QUESTIONS);
    const median = lengths[100];
    expect(median).toBeGreaterThanOrEqual(17);
    expect(median).toBeLessThanOrEqual(25);
    expect(lengths.filter((l) => l === MIN_QUESTIONS).length).toBeLessThan(lengths.length * 0.4);
    // Les profils incohérents peuvent aller jusqu'au maximum, mais pas la majorité
    expect(lengths.filter((l) => l >= MAX_QUESTIONS).length).toBeLessThan(lengths.length * 0.35);
  });

  it('ne s’arrête tout seul que sur un top 3 net et stable', () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const answers = play(quiz, randomPlayer(seed));
      if (answers.length >= MAX_QUESTIONS || !quiz.eligible(answers).length) continue;
      // Écart suffisant entre la 3e et la 4e certif…
      const { pool } = rankCerts(quiz.profileOf(answers), certs);
      expect(pool[TOP - 1].score - pool[TOP].score).toBeGreaterThanOrEqual(NET_MARGIN);
      // …et même top 3 avant chacune des dernières réponses
      const top3 = (a) => rankCerts(quiz.profileOf(a), certs).pool.slice(0, TOP).map((x) => x.cert.id).sort().join();
      for (let k = 1; k <= STABLE_ANSWERS; k += 1) expect(top3(answers.slice(0, -k))).toBe(top3(answers));
      expect(quiz.isNet(answers)).toBe(true);
    }
  });

  it('pose en moyenne plus de questions à un profil flou qu’à un profil clair', () => {
    const mean = (xs) => xs.reduce((sum, x) => sum + x, 0) / xs.length;
    // Profil clair : toujours la réponse qui donne le plus de points sur un même axe (contraintes ouvertes)
    const clearPlayer = (axis) => (q) => {
      const value = ({ effects: e }) => (e.axes?.[axis] ?? 0) * 10 + (e.maxWeeks === null || e.lang === 'any' || e.format === 'any' ? 1 : 0);
      return q.answers.reduce((best, x, i) => (value(x) > value(q.answers[best]) ? i : best), 0);
    };
    const clear = mean(AXES.map((axis) => play(quiz, clearPlayer(axis)).length));
    const blurry = mean(Array.from({ length: 60 }, (_, i) => play(quiz, randomPlayer(500 + i)).length));
    expect(blurry).toBeGreaterThan(clear + 2);
  });

  it('ne s’arrête avant le maximum que si le top 3 est net ou s’il n’y a plus rien à demander', () => {
    for (let seed = 1; seed <= 50; seed += 1) {
      const answers = play(quiz, randomPlayer(seed));
      if (answers.length < MAX_QUESTIONS && quiz.clarity(answers) < 1) expect(quiz.eligible(answers)).toEqual([]);
    }
  });

  it('n’affiche une netteté de 100 % que lorsque le quiz peut s’arrêter', () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      const answers = play(quiz, randomPlayer(seed));
      // Tant que le quiz continue (moins de 15 questions, ou top 3 encore instable), la jauge reste sous 100 %
      for (let n = quiz.general.length; n < answers.length; n += 1) {
        expect(quiz.clarity(answers.slice(0, n))).toBeLessThan(1);
      }
    }
  });

  it('n’accepte comme partie jouable que ce que le quiz a pu poser', () => {
    const answers = play(quiz, randomPlayer(11));
    expect(quiz.isPlayable(answers)).toBe(true);
    expect(quiz.isPlayable(answers.slice(0, quiz.general.length + 1))).toBe(true); // résultat demandé plus tôt
    expect(quiz.isPlayable(answers.slice(0, quiz.general.length - 1))).toBe(false); // phase générale incomplète
    expect(quiz.isPlayable([...answers.slice(0, 9), answers[10], answers[9]])).toBe(false); // ordre impossible
    const forged = [...answers.slice(0, quiz.general.length), ...questions.filter((q) => q.phase !== 'general').map((q) => ({ q: q.id, a: 0 }))];
    expect(quiz.isPlayable(forged)).toBe(false);
  });

  it('permet à chaque certif de sortir en tête avec au moins un jeu de réponses', () => {
    const missing = certs.filter((c) => !findWinningAnswers(quiz, c.id)).map((c) => c.id);
    expect(missing).toEqual([]);
  });
});

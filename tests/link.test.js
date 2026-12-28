import { describe, expect, it } from 'vitest';
import { decodeAnswers, encodeAnswers } from '../src/link.js';
import { questions } from './helpers.js';

describe('lien de partage', () => {
  it('encode puis décode à l’identique, dans l’ordre', () => {
    const answers = [
      { q: questions[3].id, a: 2 },
      { q: questions[0].id, a: questions[0].maxChoices === 2 ? [0] : 0 },
      { q: questions.at(-1).id, a: 1 },
    ];
    const code = encodeAnswers(answers, questions);
    expect(code).toMatch(/^[0-9a-z]+$/);
    expect(decodeAnswers(code, questions)).toEqual(answers);
  });

  it('rejette un code invalide', () => {
    expect(decodeAnswers('', questions)).toBeNull();
    expect(decodeAnswers('01', questions)).toBeNull(); // réponse manquante
    expect(decodeAnswers('zz0', questions)).toBeNull(); // question inexistante
    expect(decodeAnswers('009', questions)).toBeNull(); // réponse hors limites
    expect(decodeAnswers('000000', questions)).toBeNull(); // question en double
    expect(decodeAnswers(undefined, questions)).toBeNull();
  });

  it('accepte « Je ne sais pas » sur une question métier, pas au-delà', () => {
    const jobIndex = questions.findIndex((q) => q.kind === 'job');
    const job = questions[jobIndex];
    const skip = job.answers.length;
    const encodedSkip = job.maxChoices === 2 ? `${skip}z` : String(skip);
    const code = jobIndex.toString(36).padStart(2, '0') + encodedSkip;
    expect(decodeAnswers(code, questions)).toEqual([{ q: job.id, a: skip }]);
    expect(decodeAnswers(jobIndex.toString(36).padStart(2, '0') + (skip + 1), questions)).toBeNull();
    const levelIndex = questions.findIndex((q) => q.kind === 'level');
    const level = questions[levelIndex];
    expect(decodeAnswers(levelIndex.toString(36).padStart(2, '0') + level.answers.length, questions)).toBeNull();
  });

  it('encode un multi-choix à 1 ou 2 réponses, et refuse une 3e ou un doublon', () => {
    const multiIndex = questions.findIndex((q) => q.maxChoices === 2);
    const multi = questions[multiIndex];
    const one = [{ q: multi.id, a: [1] }];
    const two = [{ q: multi.id, a: [2, 0] }];
    expect(decodeAnswers(encodeAnswers(one, questions), questions)).toEqual([{ q: multi.id, a: [1] }]);
    expect(decodeAnswers(encodeAnswers(two, questions), questions)).toEqual([{ q: multi.id, a: [0, 2] }]);
    const prefix = multiIndex.toString(36).padStart(2, '0');
    expect(decodeAnswers(`${prefix}00`, questions)).toBeNull();
    expect(decodeAnswers(`${prefix}1`, questions)).toBeNull();
  });
});

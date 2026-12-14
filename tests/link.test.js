import { describe, expect, it } from 'vitest';
import { decodeAnswers, encodeAnswers } from '../src/link.js';
import { questions } from './helpers.js';

describe('lien de partage', () => {
  it('encode puis décode à l’identique, dans l’ordre', () => {
    const answers = [
      { q: questions[3].id, a: 2 },
      { q: questions[0].id, a: 0 },
      { q: questions.at(-1).id, a: 1 },
    ];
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
    expect(decodeAnswers(undefined, questions)).toBeNull();
  });
});

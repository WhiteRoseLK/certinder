import { readFileSync } from 'node:fs';

const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
export const certsData = load('certs.json');
export const certs = certsData.certs;
export const questions = load('questions.json');
export const questionsById = new Map(questions.map((q) => [q.id, q]));

/** Construit la liste de réponses à partir de { idQuestion: indexRéponse }. */
export function answersFrom(choices) {
  return Object.entries(choices).map(([q, a]) => ({ q, a }));
}

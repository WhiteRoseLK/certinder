import { readFileSync } from 'node:fs';

const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
export const certsData = load('certs.json');
export const questions = load('questions.json');

/** Construit la liste d'index à partir de { idQuestion: indexRéponse } (0 par défaut). */
export function answersFrom(choices) {
  return questions.map((q) => choices[q.id] ?? 0);
}

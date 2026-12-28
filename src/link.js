// Lien de partage : les réponses encodées dans l'URL, sans rien envoyer à un serveur.

import { isMulti, isNeutral, isValidAnswer, normalizeSelection } from './adaptive.js';

const PAIR_NONE = 'z'; // second caractère d'un multi-choix à une seule réponse

function encodeAnswer(question, a) {
  if (isNeutral(question, a)) return isMulti(question) ? `${a}${PAIR_NONE}` : String(a);
  if (!isMulti(question)) return String(a);
  const picks = normalizeSelection(Array.isArray(a) ? a : [a]);
  return String(picks[0]) + (picks.length === 2 ? String(picks[1]) : PAIR_NONE);
}

/**
 * Encode les réponses : pour chaque réponse, la position de la question dans la banque en base 36
 * sur 2 caractères, puis la réponse. Un choix unique tient sur 1 chiffre. Un multi-choix tient sur
 * 2 caractères : les deux index triés, ou l'index suivi de `z` s'il n'y a qu'un choix. Sur une
 * question métier, l'index égal au nombre de réponses désigne « Je ne sais pas ».
 */
export function encodeAnswers(answers, questions) {
  const position = new Map(questions.map((q, i) => [q.id, i]));
  const byId = new Map(questions.map((q) => [q.id, q]));
  return answers.map(({ q, a }) => position.get(q).toString(36).padStart(2, '0') + encodeAnswer(byId.get(q), a)).join('');
}

function readAnswer(question, code, i) {
  if (!isMulti(question)) {
    if (i >= code.length) return null;
    const a = Number(code[i]);
    return Number.isInteger(a) ? { a, next: i + 1 } : null;
  }
  if (i + 1 >= code.length) return null;
  const first = Number(code[i]);
  const second = code[i + 1];
  if (!Number.isInteger(first)) return null;
  if (isNeutral(question, first)) {
    if (second !== PAIR_NONE) return null;
    return { a: first, next: i + 2 };
  }
  if (second === PAIR_NONE) return { a: [first], next: i + 2 };
  const other = Number(second);
  if (!Number.isInteger(other) || other === first) return null;
  return { a: normalizeSelection([first, other]), next: i + 2 };
}

/** Décode un lien de partage ; renvoie null s'il est invalide. */
export function decodeAnswers(code, questions) {
  if (typeof code !== 'string' || !code.length || !/^[0-9a-z]+$/.test(code)) return null;
  const answers = [];
  const seen = new Set();
  let i = 0;
  while (i < code.length) {
    if (i + 2 > code.length) return null;
    const question = questions[parseInt(code.slice(i, i + 2), 36)];
    if (!question || seen.has(question.id)) return null;
    const parsed = readAnswer(question, code, i + 2);
    if (!parsed || !isValidAnswer(question, parsed.a)) return null;
    seen.add(question.id);
    answers.push({ q: question.id, a: parsed.a });
    i = parsed.next;
  }
  return answers;
}

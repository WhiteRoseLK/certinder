// Lien de partage : les réponses encodées dans l'URL, sans rien envoyer à un serveur.

/**
 * Encode les réponses : pour chaque réponse, la position de la question dans la banque en base 36
 * sur 2 caractères, puis l'index de la réponse (1 chiffre). Sur une question métier, l'index égal
 * au nombre de réponses désigne « Je ne sais pas ».
 */
export function encodeAnswers(answers, questions) {
  const position = new Map(questions.map((q, i) => [q.id, i]));
  return answers.map(({ q, a }) => position.get(q).toString(36).padStart(2, '0') + a).join('');
}

/** Décode un lien de partage ; renvoie null s'il est invalide. */
export function decodeAnswers(code, questions) {
  if (typeof code !== 'string' || !code.length || code.length % 3 !== 0 || !/^[0-9a-z]+$/.test(code)) return null;
  const answers = [];
  const seen = new Set();
  for (let i = 0; i < code.length; i += 3) {
    const question = questions[parseInt(code.slice(i, i + 2), 36)];
    const a = Number(code[i + 2]);
    const max = question?.kind === 'job' ? question.answers.length : (question?.answers.length ?? 0) - 1;
    if (!question || seen.has(question.id) || !Number.isInteger(a) || a < 0 || a > max) return null;
    seen.add(question.id);
    answers.push({ q: question.id, a });
  }
  return answers;
}

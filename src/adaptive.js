// Quiz adaptatif : trouver le métier visé, puis la spécialité et l'expérience. Fonctions pures, sans DOM.

// Seuils calibrés par simulation (scripts/simulate.mjs, tests/adaptive.test.js, docs/data.md).
export const NOISE = 0.15; // part des réponses « hors profil » qu'un vrai métier peut donner
export const CONFIDENT = 0.9; // probabilité du métier n°1 à partir de laquelle on peut s'arrêter
export const MIN_JOB_QUESTIONS = 13; // pas d'arrêt automatique avant
export const MAX_JOB_QUESTIONS = 20; // arrêt forcé, si le métier reste flou
export const EARLY_FINISH = 6; // « Passer aux dernières questions » proposé à partir de là
export const ALTERNATIVE_MIN = 0.15; // un 2e métier au-dessus de ce seuil est affiché comme alternative
export const MIXED_OPP_MIN = 5; // questions citant le métier, minimum pour juger un profil mixte
export const MIXED_HITS_MIN = 3; // réponses citant le métier, minimum pour une alternative mixte
export const MIXED_RATE_MIN = 0.55; // taux de réponses typiques du 2e métier
export const MIXED_RATE_RATIO = 0.6; // le 2e métier doit rester proche du 1er en taux de réponses
export const UNSURE = 0.5; // sous cette certitude, le résultat invite à refaire le quiz
/** Part du modèle « 2 choix » dans le gain d'information d'une question multi-choix. */
export const MULTI_PAIR_PRIOR = 0.5;

/** Nombre maximal de réponses cochables. 1 par défaut ; 2 sur les questions d'affinité. */
export const maxChoicesOf = (question) => (question?.kind === 'job' && question.maxChoices === 2 ? 2 : 1);

export const isMulti = (question) => maxChoicesOf(question) === 2;

/** Index de la réponse neutre « Je ne sais pas », ajoutée après les réponses métier. */
export const neutralIndex = (question) => (question?.kind === 'job' ? question.answers.length : -1);

/** Vrai si `a` est la réponse neutre : elle n'altère aucune probabilité. */
export const isNeutral = (question, a) => question?.kind === 'job' && a === question.answers.length;

/** Index cochés, toujours sous forme de tableau. La réponse neutre donne un tableau vide. */
export function selectedIndexes(question, a) {
  if (isNeutral(question, a) || a === undefined || a === null) return [];
  return Array.isArray(a) ? a : [a];
}

/** Trie et dédoublonne une sélection multi-choix, pour un encodage stable. */
export function normalizeSelection(indexes) {
  return [...new Set(indexes)].sort((x, y) => x - y);
}

/** Vrai si `a` est une réponse acceptable pour cette question. */
export function isValidAnswer(question, a) {
  if (!question) return false;
  if (isNeutral(question, a)) return true;
  if (isMulti(question)) {
    if (Number.isInteger(a)) return a >= 0 && a < question.answers.length;
    if (!Array.isArray(a) || a.length < 1 || a.length > 2) return false;
    if (new Set(a).size !== a.length) return false;
    return a.every((i) => Number.isInteger(i) && i >= 0 && i < question.answers.length);
  }
  const max = question.kind === 'job' ? question.answers.length : question.answers.length - 1;
  return Number.isInteger(a) && a >= 0 && a <= max;
}

/** Compare deux réponses, y compris deux sélections multi-choix. */
export function sameAnswer(a, b) {
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    const left = normalizeSelection(a);
    const right = normalizeSelection(b);
    return left.every((x, i) => x === right[i]);
  }
  return a === b;
}

/**
 * Vraisemblance de la réponse `a` à la question `q` pour le métier `job`. Les réponses qui citent le
 * métier se partagent 1 - NOISE, les autres se partagent NOISE. Une question qui ne cite pas le métier
 * ne dit rien sur lui : toutes ses réponses sont équiprobables. La réponse neutre a une vraisemblance 1.
 */
export function likelihood(question, a, job) {
  if (isNeutral(question, a)) return 1;
  const n = question.answers.length;
  const tagged = question.answers.filter((x) => x.jobs.includes(job)).length;
  if (!tagged) return 1 / n;
  return question.answers[a].jobs.includes(job) ? (1 - NOISE) / tagged : NOISE / (n - tagged);
}

const pairKey = (i, j) => (i < j ? `${i},${j}` : `${j},${i}`);
const pairCache = new WeakMap();

function pairTable(question, job) {
  let byJob = pairCache.get(question);
  if (!byJob) {
    byJob = new Map();
    pairCache.set(question, byJob);
  }
  if (byJob.has(job)) return byJob.get(job);
  const n = question.answers.length;
  const table = new Map();
  let total = 0;
  for (let x = 0; x < n; x += 1) {
    for (let y = x + 1; y < n; y += 1) {
      const p = (likelihood(question, x, job) + likelihood(question, y, job)) / 2;
      table.set(pairKey(x, y), p);
      total += p;
    }
  }
  const fallback = 1 / ((n * (n - 1)) / 2);
  for (const [key, p] of table) table.set(key, total ? p / total : fallback);
  byJob.set(job, table);
  return table;
}

/**
 * Vraisemblance d'une paire : moyenne des deux vraisemblances simples, puis normalisation pour que
 * les paires d'un métier forment une distribution. 1 choix garde le poids plein ; 2 choix partagent
 * le poids de la question sans compter comme deux questions.
 */
export function pairLikelihood(question, i, j, job) {
  return pairTable(question, job).get(pairKey(i, j));
}

/** Vraisemblance de la sélection (1 index, 2 index, ou neutre) pour un métier. */
export function selectionLikelihood(question, a, job) {
  if (isNeutral(question, a)) return 1;
  const picks = selectedIndexes(question, a);
  if (picks.length <= 1) return likelihood(question, picks[0], job);
  return pairLikelihood(question, picks[0], picks[1], job);
}

const entropy = (ps) => -ps.reduce((s, p) => (p > 0 ? s + p * Math.log2(p) : s), 0);

/** Toutes les sélections possibles d'une question multi-choix : chaque réponse seule, puis chaque paire. */
export function multiOutcomes(question) {
  const n = question.answers.length;
  const outcomes = [];
  for (let i = 0; i < n; i += 1) outcomes.push([i]);
  for (let i = 0; i < n; i += 1) for (let j = i + 1; j < n; j += 1) outcomes.push([i, j]);
  return outcomes;
}

/** État du quiz, recalculé à partir des réponses : il n'y a rien d'autre à mémoriser. */
export function createQuiz(questions, jobs) {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const jobQuestions = questions.filter((q) => q.kind === 'job');
  const levelQuestion = questions.find((q) => q.kind === 'level');
  const jobIds = jobs.map((j) => j.id);

  const jobAnswers = (answers) => answers.filter((x) => byId.get(x.q)?.kind === 'job');

  /** Probabilité de chaque métier (même ordre que `jobs`), a priori uniforme. */
  function probabilities(answers) {
    const logs = jobIds.map(() => 0);
    for (const { q, a } of jobAnswers(answers)) {
      const question = byId.get(q);
      if (isNeutral(question, a)) continue;
      jobIds.forEach((job, i) => {
        logs[i] += Math.log(selectionLikelihood(question, a, job));
      });
    }
    const max = Math.max(...logs);
    const w = logs.map((l) => Math.exp(l - max));
    const total = w.reduce((s, x) => s + x, 0);
    return w.map((x) => x / total);
  }

  /** Métiers du plus probable au moins probable (égalité : ordre du fichier). */
  function ranking(answers) {
    const ps = probabilities(answers);
    return jobs.map((job, i) => ({ job, p: ps[i], i })).sort((x, y) => y.p - x.p || x.i - y.i);
  }

  /**
   * Affinité de chaque métier d'après le partage des réponses : `hits` = réponses qui le citent,
   * `opp` = questions posées qui le citent, `rate` = hits / opp. Les « Je ne sais pas » sont ignorés.
   * Sur un choix multiple, le métier est touché dès qu'une des réponses cochées le cite.
   */
  function affinity(answers) {
    const hits = Object.fromEntries(jobIds.map((id) => [id, 0]));
    const opp = Object.fromEntries(jobIds.map((id) => [id, 0]));
    for (const { q, a } of jobAnswers(answers)) {
      const question = byId.get(q);
      if (isNeutral(question, a)) continue;
      const chosen = selectedIndexes(question, a).map((i) => question.answers[i]);
      for (const id of jobIds) {
        if (question.answers.some((x) => x.jobs.includes(id))) opp[id] += 1;
        if (chosen.some((x) => x.jobs.includes(id))) hits[id] += 1;
      }
    }
    return jobs.map((job) => ({
      job,
      hits: hits[job.id],
      opp: opp[job.id],
      rate: opp[job.id] ? hits[job.id] / opp[job.id] : 0,
    }));
  }

  /** 2e métier d'un profil mixte : taux de réponses proche du métier n°1, malgré un posterior trop tranché. */
  function mixedAlternative(answers, winnerId) {
    const scores = affinity(answers);
    const winner = scores.find((x) => x.job.id === winnerId);
    if (!winner || winner.rate <= 0) return null;
    return (
      scores
        .filter(
          (x) =>
            x.job.id !== winnerId &&
            x.opp >= MIXED_OPP_MIN &&
            x.hits >= MIXED_HITS_MIN &&
            x.rate >= MIXED_RATE_MIN &&
            x.rate >= MIXED_RATE_RATIO * winner.rate,
        )
        .sort((a, b) => b.rate - a.rate || b.hits - a.hits || a.job.id.localeCompare(b.job.id))[0] ?? null
    );
  }

  function gainFromOutcomes(ps, outcomes, likelihoodOf) {
    let expected = 0;
    let mass = 0;
    const joints = outcomes.map((outcome) => {
      const joint = jobIds.map((job, i) => ps[i] * likelihoodOf(outcome, job));
      const pa = joint.reduce((s, x) => s + x, 0);
      mass += pa;
      return { joint, pa };
    });
    if (mass <= 0) return 0;
    for (const { joint, pa } of joints) {
      if (pa > 0) expected += (pa / mass) * entropy(joint.map((x) => x / pa));
    }
    return entropy(ps) - expected;
  }

  /** Gain d'information attendu d'une question (en bits) sur la distribution des métiers. */
  function informationGain(question, ps) {
    const single = gainFromOutcomes(
      ps,
      question.answers.map((_, a) => a),
      (a, job) => likelihood(question, a, job),
    );
    if (!isMulti(question)) return single;
    const pairs = [];
    for (let i = 0; i < question.answers.length; i += 1)
      for (let j = i + 1; j < question.answers.length; j += 1) pairs.push([i, j]);
    const pairGain = gainFromOutcomes(ps, pairs, ([i, j], job) => pairLikelihood(question, i, j, job));
    return (1 - MULTI_PAIR_PRIOR) * single + MULTI_PAIR_PRIOR * pairGain;
  }

  function eligible(answers) {
    const asked = new Set(answers.map((x) => x.q));
    return jobQuestions.filter((q) => !asked.has(q.id));
  }

  /** Question métier la plus utile (égalité : ordre de la banque), ou null s'il n'en reste plus. */
  function bestJobQuestion(answers) {
    const ps = probabilities(answers);
    let best = null;
    let bestGain = -Infinity;
    for (const question of eligible(answers)) {
      const gain = informationGain(question, ps);
      if (gain > bestGain) {
        best = question;
        bestGain = gain;
      }
    }
    return best;
  }

  /** Vrai quand la recherche du métier est finie (le reste : spécialité, expérience). */
  function jobPhaseDone(answers) {
    if (answers.some((x) => byId.get(x.q)?.kind !== 'job')) return true;
    const n = jobAnswers(answers).length;
    if (n >= MAX_JOB_QUESTIONS) return true;
    if (n >= MIN_JOB_QUESTIONS && ranking(answers)[0].p >= CONFIDENT) return true;
    return !eligible(answers).length;
  }

  /**
   * Question suivante, ou null quand le quiz est fini. Avec `finishNow` (bouton du joueur, permis à
   * partir de EARLY_FINISH questions métier), on passe directement aux dernières questions.
   */
  function next(answers, { finishNow = false } = {}) {
    const early = finishNow && jobAnswers(answers).length >= EARLY_FINISH;
    if (!early && !jobPhaseDone(answers)) return bestJobQuestion(answers);
    const asked = new Set(answers.map((x) => x.q));
    const specialty = ranking(answers)[0].job.specialty;
    if (specialty && !asked.has(specialty)) return byId.get(specialty);
    return asked.has(levelQuestion.id) ? null : levelQuestion;
  }

  return {
    jobQuestions,
    probabilities,
    ranking,
    affinity,
    informationGain,
    eligible,
    jobPhaseDone,
    next,
    jobAnswers,
    canFinishEarly: (answers) => !jobPhaseDone(answers) && jobAnswers(answers).length >= EARLY_FINISH,

    /** Probabilité réelle du métier n°1, de 0 à 1, pour la jauge. */
    clarity(answers) {
      return ranking(answers)[0].p;
    },

    /** Résultat : métier, alternative éventuelle, spécialité et étape de départ. */
    result(answers) {
      const [first, second] = ranking(answers);
      const pick = (kind) => {
        const x = answers.find((y) => byId.get(y.q)?.kind === kind);
        return x ? byId.get(x.q).answers[x.a] : null;
      };
      const mixed = mixedAlternative(answers, first.job.id);
      let p = first.p;
      let alternative = null;
      if (mixed) {
        const winnerRate = affinity(answers).find((x) => x.job.id === first.job.id).rate;
        const total = winnerRate + mixed.rate;
        p = total ? winnerRate / total : first.p;
        alternative = { job: mixed.job, p: total ? mixed.rate / total : mixed.rate };
      } else if (second && second.p >= ALTERNATIVE_MIN) {
        alternative = { job: second.job, p: second.p };
      }
      return {
        job: first.job,
        p,
        alternative,
        specialty: pick('specialty')?.specialty ?? null,
        stage: pick('level')?.stage ?? null,
      };
    },

    /**
     * Vrai si ces réponses sont une partie complète que le quiz a pu produire : chaque question est
     * celle qu'il aurait posée, avec ou sans le bouton « Passer aux dernières questions ». Sert à
     * refuser les liens de partage fabriqués.
     */
    isPlayable(answers) {
      if (next(answers) !== null) return false;
      return answers.every((x, i) => {
        const question = byId.get(x.q);
        if (!isValidAnswer(question, x.a)) return false;
        const prefix = answers.slice(0, i);
        return next(prefix)?.id === x.q || next(prefix, { finishNow: true })?.id === x.q;
      });
    },
  };
}

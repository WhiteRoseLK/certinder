// Quiz adaptatif : trouver le métier visé, puis la spécialité et l'expérience. Fonctions pures, sans DOM.

// Seuils calibrés par simulation (scripts/simulate.mjs, tests/adaptive.test.js, docs/data.md).
export const NOISE = 0.15; // part des réponses « hors profil » qu'un vrai métier peut donner
export const CONFIDENT = 0.9; // probabilité du métier n°1 à partir de laquelle on peut s'arrêter
export const MIN_JOB_QUESTIONS = 12; // pas d'arrêt automatique avant
export const MAX_JOB_QUESTIONS = 20; // arrêt forcé, si le métier reste flou
export const EARLY_FINISH = 6; // « Passer aux dernières questions » proposé à partir de là
export const ALTERNATIVE_MIN = 0.15; // un 2e métier au-dessus de ce seuil est affiché comme alternative

/**
 * Vraisemblance de la réponse `a` à la question `q` pour le métier `job`. Les réponses qui citent le
 * métier se partagent 1 - NOISE, les autres se partagent NOISE. Une question qui ne cite pas le métier
 * ne dit rien sur lui : toutes ses réponses sont équiprobables.
 */
export function likelihood(question, a, job) {
  const n = question.answers.length;
  const tagged = question.answers.filter((x) => x.jobs.includes(job)).length;
  if (!tagged) return 1 / n;
  return question.answers[a].jobs.includes(job) ? (1 - NOISE) / tagged : NOISE / (n - tagged);
}

const entropy = (ps) => -ps.reduce((s, p) => (p > 0 ? s + p * Math.log2(p) : s), 0);

/** État du quiz, recalculé à partir des réponses : il n'y a rien d'autre à mémoriser. */
export function createQuiz(questions, jobs) {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const jobQuestions = questions.filter((q) => q.kind === 'job');
  const levelQuestion = questions.find((q) => q.kind === 'level');
  const jobIds = jobs.map((j) => j.id);
  const jobsById = new Map(jobs.map((j) => [j.id, j]));

  const jobAnswers = (answers) => answers.filter((x) => byId.get(x.q)?.kind === 'job');

  /** Probabilité de chaque métier (même ordre que `jobs`), a priori uniforme. */
  function probabilities(answers) {
    const logs = jobIds.map(() => 0);
    for (const { q, a } of jobAnswers(answers)) {
      const question = byId.get(q);
      jobIds.forEach((job, i) => {
        logs[i] += Math.log(likelihood(question, a, job));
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

  /** Gain d'information attendu d'une question (en bits) sur la distribution des métiers. */
  function informationGain(question, ps) {
    let expected = 0;
    question.answers.forEach((_, a) => {
      const joint = jobIds.map((job, i) => ps[i] * likelihood(question, a, job));
      const pa = joint.reduce((s, x) => s + x, 0);
      if (pa > 0) expected += pa * entropy(joint.map((x) => x / pa));
    });
    return entropy(ps) - expected;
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
    informationGain,
    eligible,
    jobPhaseDone,
    next,
    jobAnswers,
    canFinishEarly: (answers) => !jobPhaseDone(answers) && jobAnswers(answers).length >= EARLY_FINISH,

    /** Certitude sur le métier n°1, de 0 à 1, pour la jauge ; 100 % seulement quand le quiz peut s'arrêter. */
    clarity(answers) {
      const ceiling = jobPhaseDone(answers) ? 1 : 0.95;
      return Math.min(ceiling, ranking(answers)[0].p / CONFIDENT);
    },

    /** Résultat : métier, alternative éventuelle, spécialité et étape de départ. */
    result(answers) {
      const [first, second] = ranking(answers);
      const pick = (kind) => {
        const x = answers.find((y) => byId.get(y.q)?.kind === kind);
        return x ? byId.get(x.q).answers[x.a] : null;
      };
      return {
        job: first.job,
        p: first.p,
        alternative: second && second.p >= ALTERNATIVE_MIN ? { job: second.job, p: second.p } : null,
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
        const prefix = answers.slice(0, i);
        return next(prefix)?.id === x.q || next(prefix, { finishNow: true })?.id === x.q;
      });
    },

    jobOf: (id) => jobsById.get(id),
  };
}

// Quiz adaptatif : choix de la question suivante et règle d'arrêt. Fonctions pures, sans DOM.
import { AXES, TOP, computeProfile, rankCerts, scoreCert } from './scoring.js';

// Seuils calibrés par simulation (tests/adaptive.test.js, docs/data.md).
export const DOMAIN_MIN = 25; // un axe sous ce score (sur 100) après la phase générale est écarté
export const MIN_QUESTIONS = 15; // pas d'arrêt automatique avant
export const MAX_QUESTIONS = 30; // arrêt forcé, si le profil reste flou
export const NET_MARGIN = 0.06; // écart de score entre la 3e et la 4e certif pour un top 3 « net »
export const STABLE_ANSWERS = 3; // le top 3 doit rester le même sur les dernières réponses
const CANDIDATES = 6; // nombre de certifs de tête que la question suivante doit départager

/** État du quiz, recalculé à partir des réponses : il n'y a rien d'autre à mémoriser. */
export function createQuiz(questions, certs) {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const general = questions.filter((q) => q.phase === 'general');
  const specific = questions.filter((q) => q.phase !== 'general');

  const profileOf = (answers) => computeProfile(answers, byId);

  /** Écart entre la 3e et la 4e certif : plus il est grand, plus le top 3 est net. */
  function gap(answers) {
    const { pool } = rankCerts(profileOf(answers), certs);
    return pool.length > TOP ? pool[TOP - 1].score - pool[TOP].score : Infinity;
  }

  const top3 = (answers) =>
    rankCerts(profileOf(answers), certs)
      .pool.slice(0, TOP)
      .map((x) => x.cert.id)
      .sort()
      .join();

  /** Vrai si le top 3 n'a pas bougé pendant les STABLE_ANSWERS dernières réponses. */
  function stable(answers) {
    if (answers.length - STABLE_ANSWERS < general.length) return false;
    const now = top3(answers);
    for (let k = 1; k <= STABLE_ANSWERS; k += 1) if (top3(answers.slice(0, -k)) !== now) return false;
    return true;
  }

  /** Top 3 net : assez d'écart avec la 4e certif, et stable malgré les dernières réponses. */
  const isNet = (answers) => gap(answers) >= NET_MARGIN && stable(answers);

  /** Domaines écartés une fois pour toutes à la fin de la phase générale. */
  function excludedDomains(answers) {
    const { axes } = profileOf(answers.slice(0, general.length));
    return new Set(AXES.filter((a) => axes[a] < DOMAIN_MIN));
  }

  /** Questions spécifiques encore posables : pas déjà posées, domaine non écarté. */
  function eligible(answers) {
    const asked = new Set(answers.map((x) => x.q));
    const excluded = excludedDomains(answers);
    return specific.filter((q) => !asked.has(q.id) && !excluded.has(q.domain));
  }

  /**
   * Utilité d'une question : à quel point ses réponses changeraient les écarts entre les certifs de tête.
   * Pour chaque réponse, on recalcule le score des candidates (centré sur leur moyenne), puis on mesure
   * la variance de ces scores d'une réponse à l'autre.
   */
  function utility(question, answers, candidates) {
    const rows = question.answers.map((_, a) => {
      const profile = profileOf([...answers, { q: question.id, a }]);
      const scores = candidates.map((c) => scoreCert(c, profile));
      const mean = scores.reduce((s, x) => s + x, 0) / scores.length;
      return scores.map((x) => x - mean);
    });
    let total = 0;
    for (let c = 0; c < candidates.length; c += 1) {
      const column = rows.map((row) => row[c]);
      const mean = column.reduce((s, x) => s + x, 0) / column.length;
      total += column.reduce((s, x) => s + (x - mean) ** 2, 0) / column.length;
    }
    return total / candidates.length;
  }

  /** Meilleure question suivante, ou null s'il n'y en a plus d'utile. */
  function bestQuestion(answers) {
    const candidates = rankCerts(profileOf(answers), certs).pool.slice(0, CANDIDATES).map((x) => x.cert);
    let best = null;
    let bestUtility = 1e-9;
    for (const question of eligible(answers)) {
      const u = utility(question, answers, candidates);
      if (u > bestUtility) {
        best = question;
        bestUtility = u;
      }
    }
    return best;
  }

  /** Question suivante, ou null quand le quiz est fini. */
  function next(answers) {
    if (answers.length < general.length) return general[answers.length];
    if (answers.length >= MAX_QUESTIONS) return null;
    if (answers.length >= MIN_QUESTIONS && isNet(answers)) return null;
    return bestQuestion(answers);
  }

  return {
    general,
    profileOf,
    excludedDomains,
    eligible,
    inGeneralPhase: (answers) => answers.length < general.length,

    next,

    isNet,

    /** Netteté du top 3, de 0 à 1, pour la jauge ; 100 % seulement quand le quiz peut s'arrêter. */
    clarity(answers) {
      const ceiling = answers.length >= MIN_QUESTIONS && stable(answers) ? 1 : 0.95;
      return Math.min(ceiling, gap(answers) / NET_MARGIN);
    },

    /**
     * Vrai si ces réponses sont une partie que le quiz a pu produire : chaque question est celle
     * qu'il aurait posée, et la partie s'arrête au plus tôt après la phase générale (bouton
     * « Voir mon résultat maintenant »). Sert à refuser les liens de partage fabriqués.
     */
    isPlayable(answers) {
      if (answers.length < general.length) return false;
      return answers.every((x, i) => next(answers.slice(0, i))?.id === x.q);
    },
  };
}

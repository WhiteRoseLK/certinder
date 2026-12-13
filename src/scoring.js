// Logique de scoring : fonctions pures, sans DOM, testées dans tests/scoring.test.js.

export const AXES = ['offensive', 'defensive', 'cloud', 'network', 'sysadmin', 'dev', 'data', 'governance'];

export const AXIS_LABELS = {
  offensive: 'Offensif',
  defensive: 'Défensif',
  cloud: 'Cloud',
  network: 'Réseau',
  sysadmin: 'Sysadmin',
  dev: 'Dev',
  data: 'Data',
  governance: 'Gouvernance',
};

// Filtres durs, dans l'ordre où on les relâche s'il reste moins de 3 certifs.
const RELAX_ORDER = ['time', 'lang'];

/**
 * Transforme les réponses (index choisi par question) en profil :
 * axes normalisés 0-100 et contraintes.
 */
export function computeProfile(answerIndexes, questions) {
  const raw = Object.fromEntries(AXES.map((a) => [a, 0]));
  const levels = [];
  const constraints = { maxWeeks: null, lang: 'any', format: 'any' };

  questions.forEach((q, i) => {
    const answer = q.answers[answerIndexes[i]];
    if (!answer) return;
    const fx = answer.effects;
    for (const [axis, pts] of Object.entries(fx.axes ?? {})) raw[axis] += pts;
    if (fx.level !== undefined) levels.push(fx.level);
    for (const key of ['maxWeeks', 'lang', 'format']) {
      if (key in fx) constraints[key] = fx[key];
    }
  });

  const max = Math.max(...Object.values(raw));
  const axes = Object.fromEntries(AXES.map((a) => [a, max > 0 ? Math.round((raw[a] / max) * 100) : 0]));
  const level = levels.length ? Math.round(levels.reduce((s, l) => s + l, 0) / levels.length) : 1;
  return { axes, level, ...constraints };
}

/**
 * Axes dominants, du plus fort au plus faible : ceux à au moins 60 % de l'axe principal
 * (3 maximum). Tableau vide si aucune réponse n'a donné de points.
 */
export function dominantAxes(axes, max = 3) {
  const sorted = AXES.filter((a) => axes[a] > 0).sort((x, y) => axes[y] - axes[x] || AXES.indexOf(x) - AXES.indexOf(y));
  if (!sorted.length) return [];
  return sorted.filter((a) => axes[a] >= axes[sorted[0]] * 0.6).slice(0, max);
}

/** Phrase sobre décrivant le profil : « offensif, puis cloud ». */
export function profileSummary(axes) {
  const labels = dominantAxes(axes).map((a) => AXIS_LABELS[a].toLowerCase());
  if (!labels.length) return 'touche-à-tout';
  if (labels.length === 1) return labels[0];
  return `${labels.slice(0, -1).join(', ')}, puis ${labels.at(-1)}`;
}

function cosine(userAxes, certAxes) {
  let dot = 0;
  let nu = 0;
  let nc = 0;
  for (const a of AXES) {
    const u = userAxes[a] ?? 0;
    const c = certAxes[a] ?? 0;
    dot += u * c;
    nu += u * u;
    nc += c * c;
  }
  return nu && nc ? dot / Math.sqrt(nu * nc) : 0;
}

export function levelFactor(certLevel, userLevel) {
  const diff = certLevel - userLevel;
  if (diff > 0) return Math.max(0.1, 1 - 0.3 * diff);
  return 1 - 0.1 * -diff;
}

function formatFactor(certFormat, wanted) {
  if (wanted === 'any' || certFormat === 'mixte' || certFormat === wanted) return 1;
  return 0.85;
}

/** Score de 0 à 1 d'une certif pour un profil (hors filtres durs). */
export function scoreCert(cert, profile) {
  return cosine(profile.axes, cert.axes) * levelFactor(cert.level, profile.level) * formatFactor(cert.exam.format, profile.format);
}

function passes(cert, profile, filter) {
  switch (filter) {
    case 'time':
      return profile.maxWeeks === null || cert.prepWeeks <= profile.maxWeeks;
    case 'lang':
      return profile.lang !== 'fr' || cert.languages.includes('fr');
    default:
      return true;
  }
}

function reasonsFor(cert, profile) {
  const reasons = [];
  const best = AXES.map((a) => [a, profile.axes[a] * cert.axes[a]])
    .filter(([, v]) => v > 0)
    .sort((x, y) => y[1] - x[1])
    .slice(0, 2)
    .map(([a]) => AXIS_LABELS[a].toLowerCase());
  if (best.length) reasons.push(`Colle à ton côté ${best.join(' et ')}`);
  const diff = cert.level - profile.level;
  if (diff === 0) reasons.push('Pile à ton niveau');
  else if (diff === 1) reasons.push('Un bon défi, sans te noyer');
  else if (diff > 1) reasons.push('Ambitieux : prévois une marche intermédiaire');
  else reasons.push('Une valeur sûre pour valider tes acquis');
  if (cert.priceEur === 0) reasons.push('Gratuit !');
  if (profile.lang === 'fr' && cert.languages.includes('fr')) reasons.push('Examen dispo en français');
  return reasons;
}

/** Parcours conseillé : la certif, puis la chaîne de ses « next » (3 étapes max). */
export function pathFor(cert, certsById) {
  const path = [cert];
  let current = cert;
  while (path.length < 3 && current.next?.length) {
    const nextCert = current.next.map((id) => certsById.get(id)).find((c) => c && !path.includes(c));
    if (!nextCert) break;
    path.push(nextCert);
    current = nextCert;
  }
  return path;
}

// En dessous de ce score, une certif « colle » trop mal pour justifier de garder tous les filtres.
const MIN_GOOD_SCORE = 0.5;

/**
 * Recommande les meilleures certifs. Tant qu'il n'y a pas `count` certifs qui collent bien
 * (score >= MIN_GOOD_SCORE), relâche les filtres (temps, puis langue)
 * et dit lesquels ont été relâchés.
 */
export function recommend(profile, certs, count = 3) {
  const certsById = new Map(certs.map((c) => [c.id, c]));
  const scored = certs
    .map((cert) => ({ cert, score: scoreCert(cert, profile) }))
    .sort((a, b) => b.score - a.score || a.cert.id.localeCompare(b.cert.id));
  const constraining = { time: profile.maxWeeks !== null, lang: profile.lang === 'fr' };
  const active = RELAX_ORDER.filter((f) => constraining[f]);
  const relaxed = [];
  const poolFor = (filters) => scored.filter(({ cert }) => filters.every((f) => passes(cert, profile, f)));
  let pool = poolFor(active);
  while (active.length && pool.filter((s) => s.score >= MIN_GOOD_SCORE).length < count) {
    relaxed.push(active.shift());
    pool = poolFor(active);
  }

  const picks = pool.slice(0, count).map(({ cert, score }) => ({
    cert,
    match: Math.round(score * 100),
    reasons: reasonsFor(cert, profile),
    path: pathFor(cert, certsById),
  }));
  return { picks, relaxed };
}

/** Encode les réponses pour le lien de partage : un chiffre par question. */
export function encodeAnswers(answerIndexes) {
  return answerIndexes.join('');
}

/** Décode un lien de partage ; renvoie null s'il est invalide. */
export function decodeAnswers(code, questions) {
  if (typeof code !== 'string' || code.length !== questions.length || !/^\d+$/.test(code)) return null;
  const answers = [...code].map(Number);
  return answers.every((a, i) => a < questions[i].answers.length) ? answers : null;
}

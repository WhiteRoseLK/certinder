// Parcours de certifications d'un métier : fonctions pures, sans DOM (tests/paths.test.js).

export const STAGES = ['debutant', 'confirme', 'expert'];
export const STAGE_LABELS = { debutant: 'Débutant', confirme: 'Confirmé', expert: 'Expert' };

/**
 * Parcours du métier, étape par étape. Une certif liée à une autre spécialité que celle choisie est
 * écartée ; sans spécialité choisie, tout le parcours est gardé.
 * @returns [{ stage, label, picks: [{ cert, why }] }]
 */
export function pathFor(job, specialty, certsById) {
  const kept = job.track.filter((t) => !t.specialty || !specialty || t.specialty === specialty);
  return STAGES.map((stage) => ({
    stage,
    label: STAGE_LABELS[stage],
    picks: kept.filter((t) => t.stage === stage).map((t) => ({ cert: certsById.get(t.cert), why: t.why })),
  }));
}

/** Étape où commence le parcours : celle de l'expérience déclarée, débutant si elle est inconnue. */
export const startStage = (stage) => stage ?? 'debutant';

/** Certifs à viser en premier : celles de l'étape de départ. */
export function firstPicks(path, stage) {
  return path.find((s) => s.stage === startStage(stage)).picks;
}

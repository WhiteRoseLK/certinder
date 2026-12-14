import { describe, expect, it } from 'vitest';
import {
  ALTERNATIVE_MIN,
  CONFIDENT,
  EARLY_FINISH,
  MAX_JOB_QUESTIONS,
  MIN_JOB_QUESTIONS,
  NOISE,
  createQuiz,
  likelihood,
} from '../src/adaptive.js';
import { jobPlayer, play, randomPlayer, rng, simulate } from '../scripts/simulate.mjs';
import { jobs, questions } from './helpers.js';

const quiz = createQuiz(questions, jobs);
const byId = new Map(questions.map((q) => [q.id, q]));
const kinds = (answers) => answers.map((x) => byId.get(x.q).kind);

describe('vraisemblance', () => {
  it('fait une distribution sur les réponses, pour chaque métier et chaque question', () => {
    for (const q of quiz.jobQuestions)
      for (const j of jobs) {
        const total = q.answers.reduce((s, _, a) => s + likelihood(q, a, j.id), 0);
        expect(total).toBeCloseTo(1, 10);
      }
  });

  it('favorise les réponses qui citent le métier, sans exclure les autres', () => {
    const q = byId.get('outil');
    const pentest = q.answers.findIndex((a) => a.jobs.includes('pentester'));
    expect(likelihood(q, pentest, 'pentester')).toBeCloseTo(1 - NOISE);
    expect(likelihood(q, (pentest + 1) % q.answers.length, 'pentester')).toBeGreaterThan(0);
  });
});

describe('quiz adaptatif', () => {
  it('démarre avec des métiers équiprobables et la question la plus informative', () => {
    const ps = quiz.probabilities([]);
    for (const p of ps) expect(p).toBeCloseTo(1 / jobs.length);
    const first = quiz.next([]);
    const gains = quiz.jobQuestions.map((q) => quiz.informationGain(q, ps));
    expect(quiz.informationGain(first, ps)).toBe(Math.max(...gains));
  });

  it('est déterministe : deux parties identiques posent les mêmes questions', () => {
    const first = play(createQuiz(questions, jobs), randomPlayer(rng(7)));
    const second = play(createQuiz(questions, jobs), randomPlayer(rng(7)));
    expect(second).toEqual(first);
  });

  it('pose les questions métier, puis la spécialité éventuelle, puis l’expérience, sans jamais répéter', () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const answers = play(quiz, randomPlayer(rng(seed)));
      expect(new Set(answers.map((x) => x.q)).size).toBe(answers.length);
      const k = kinds(answers);
      expect(k.at(-1)).toBe('level');
      const n = k.filter((x) => x === 'job').length;
      expect(k.slice(0, n).every((x) => x === 'job')).toBe(true);
      const { job } = quiz.result(answers);
      expect(k.slice(n, -1)).toEqual(job.specialty ? ['specialty'] : []);
      if (job.specialty) expect(answers[n].q).toBe(job.specialty);
    }
  });

  it('pose entre MIN et MAX questions métier, et ne s’arrête avant le max que sur un métier sûr', () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const answers = play(quiz, randomPlayer(rng(100 + seed)));
      const jobAnswers = quiz.jobAnswers(answers);
      expect(jobAnswers.length).toBeGreaterThanOrEqual(MIN_JOB_QUESTIONS);
      expect(jobAnswers.length).toBeLessThanOrEqual(MAX_JOB_QUESTIONS);
      if (jobAnswers.length < MAX_JOB_QUESTIONS) expect(quiz.ranking(jobAnswers)[0].p).toBeGreaterThanOrEqual(CONFIDENT);
    }
  });

  it('n’affiche une certitude de 100 % que lorsque la recherche du métier peut s’arrêter', () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const answers = quiz.jobAnswers(play(quiz, randomPlayer(rng(200 + seed))));
      for (let n = 0; n < answers.length; n += 1) expect(quiz.clarity(answers.slice(0, n))).toBeLessThan(1);
      expect(quiz.clarity(answers)).toBeLessThanOrEqual(1);
    }
  });

  it('permet de passer aux dernières questions après EARLY_FINISH questions métier', () => {
    const answers = quiz.jobAnswers(play(quiz, jobPlayer('cloud', rng(3))));
    const prefix = answers.slice(0, EARLY_FINISH - 1);
    expect(quiz.canFinishEarly(prefix)).toBe(false);
    expect(quiz.next(prefix, { finishNow: true }).kind).toBe('job');
    const early = answers.slice(0, EARLY_FINISH);
    expect(quiz.canFinishEarly(early)).toBe(true);
    const spe = quiz.next(early, { finishNow: true });
    expect(spe.id).toBe('spe-cloud');
    const withSpe = [...early, { q: spe.id, a: 1 }];
    expect(quiz.next(withSpe).kind).toBe('level');
    const done = [...withSpe, { q: 'experience', a: 0 }];
    expect(quiz.next(done)).toBeNull();
    expect(quiz.isPlayable(done)).toBe(true);
    expect(quiz.result(done)).toMatchObject({ specialty: 'azure', stage: 'debutant' });
  });

  it('n’accepte comme partie jouable qu’une partie complète que le quiz a pu poser', () => {
    const answers = play(quiz, randomPlayer(rng(11)));
    expect(quiz.isPlayable(answers)).toBe(true);
    expect(quiz.isPlayable(answers.slice(0, -1))).toBe(false); // pas finie
    expect(quiz.isPlayable([answers[1], answers[0], ...answers.slice(2)])).toBe(false); // ordre impossible
    expect(quiz.isPlayable([...answers.slice(0, 3), ...answers.slice(-1)])).toBe(false); // fin trop tôt
    const forged = [...quiz.jobQuestions.map((q) => ({ q: q.id, a: 0 })), { q: 'experience', a: 0 }];
    expect(quiz.isPlayable(forged)).toBe(false);
  });

  it('retrouve chaque métier pour un joueur cohérent, et presque toujours avec 20 % de hasard', () => {
    const { coherent, noisy } = simulate(quiz, { perJob: 10, randoms: 0 });
    expect(coherent.found).toBe(coherent.total);
    expect(noisy.top1 / noisy.total).toBeGreaterThanOrEqual(0.9);
    expect(noisy.top2 / noisy.total).toBeGreaterThanOrEqual(0.98);
  });

  it('pose plus de questions à un profil flou qu’à un profil clair', () => {
    const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    const { coherent, random } = simulate(quiz, { perJob: 3, randoms: 60, noise: 0 });
    expect(median(random.lengths)).toBeGreaterThanOrEqual(median(coherent.lengths) + 3);
  });

  it('propose une alternative quand le 2e métier reste plausible', () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const answers = play(quiz, randomPlayer(rng(300 + seed)));
      const [, second] = quiz.ranking(answers);
      const { alternative } = quiz.result(answers);
      expect(Boolean(alternative)).toBe(second.p >= ALTERNATIVE_MIN);
    }
  });
});

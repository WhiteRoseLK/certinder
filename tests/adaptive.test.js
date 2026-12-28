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
import { jobs, questions } from './helpers.js';
import { MIXED_PAIRS, jobPlayer, mixedPlayer, play, randomPlayer, rng, simulate } from './simulate.js';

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

  it('affiche la probabilité réelle du métier n°1, sans plafond artificiel', () => {
    expect(quiz.clarity([])).toBeCloseTo(1 / jobs.length);
    for (let seed = 1; seed <= 20; seed += 1) {
      const answers = quiz.jobAnswers(play(quiz, randomPlayer(rng(200 + seed))));
      for (let n = 0; n <= answers.length; n += 1) {
        const prefix = answers.slice(0, n);
        expect(quiz.clarity(prefix)).toBeCloseTo(quiz.ranking(prefix)[0].p);
        expect(quiz.clarity(prefix)).toBeGreaterThan(0);
        expect(quiz.clarity(prefix)).toBeLessThanOrEqual(1);
      }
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
      if (second.p >= ALTERNATIVE_MIN) expect(alternative).toBeTruthy();
    }
  });

  it('montre une alternative pertinente sur les profils mixtes, sans certitude trop tranchée', () => {
    for (const [jobA, jobB] of MIXED_PAIRS) {
      let relevant = 0;
      let overconfident = 0;
      const n = 25;
      for (let s = 1; s <= n; s += 1) {
        const result = quiz.result(play(quiz, mixedPlayer(jobA, jobB, rng(s))));
        const ids = new Set([result.job.id, result.alternative?.job.id]);
        if (ids.has(jobA) && ids.has(jobB)) relevant += 1;
        if (result.p >= 0.9 && !result.alternative) overconfident += 1;
      }
      expect(relevant / n, `${jobA}/${jobB}`).toBeGreaterThanOrEqual(0.45);
      expect(overconfident / n, `${jobA}/${jobB}`).toBeLessThanOrEqual(0.4);
    }
  });

  it('partage le poids d’un multi-choix : 1 réponse garde le poids plein, 2 réponses restent une seule question', () => {
    const q = quiz.jobQuestions.find((x) => x.maxChoices === 2);
    const one = [{ q: q.id, a: [0] }];
    const asSingle = [{ q: q.id, a: 0 }];
    expect(quiz.probabilities(one)).toEqual(quiz.probabilities(asSingle));
    const two = [{ q: q.id, a: [0, 1] }];
    const twice = [
      { q: q.id, a: 0 },
      { q: q.id, a: 1 },
    ];
    expect(quiz.probabilities(two)).not.toEqual(quiz.probabilities(twice));
    const mixedQ = byId.get('equipe-secu');
    const soc = mixedQ.answers.findIndex((a) => a.jobs.includes('soc-analyst') && !a.jobs.includes('incident-responder'));
    const ir = mixedQ.answers.findIndex((a) => a.jobs.includes('incident-responder') && !a.jobs.includes('soc-analyst'));
    const both = quiz.affinity([{ q: mixedQ.id, a: [soc, ir] }]);
    expect(both.find((x) => x.job.id === 'soc-analyst').hits).toBe(1);
    expect(both.find((x) => x.job.id === 'incident-responder').hits).toBe(1);
  });

  it('accepte une partie jouable avec 1 ou 2 choix, et refuse 3 choix', () => {
    const answers = play(quiz, jobPlayer('soc-analyst', rng(4)));
    expect(quiz.isPlayable(answers)).toBe(true);
    const multi = answers.find((x) => byId.get(x.q).maxChoices === 2 && Array.isArray(x.a));
    expect(multi).toBeTruthy();
    const forged = answers.map((x) => (x === multi ? { q: x.q, a: [0, 1, 2] } : x));
    expect(quiz.isPlayable(forged)).toBe(false);
  });

  it('ignore « Je ne sais pas » : les probabilités restent inchangées et le quiz avance', () => {
    const first = quiz.next([]);
    const skip = { q: first.id, a: first.answers.length };
    expect(quiz.probabilities([skip])).toEqual(quiz.probabilities([]));
    const next = quiz.next([skip]);
    expect(next).toBeTruthy();
    expect(next.id).not.toBe(first.id);
    const answers = [{ q: first.id, a: 0 }];
    const after = quiz.probabilities(answers);
    const skippedThen = [...answers, { q: next.id, a: next.answers.length }];
    expect(quiz.probabilities(skippedThen)).toEqual(after);
    const finished = play(quiz, (q) => (q.kind === 'job' ? q.answers.length : 0));
    expect(quiz.isPlayable(finished)).toBe(true);
    expect(quiz.jobAnswers(finished).every((x) => x.a === byId.get(x.q).answers.length)).toBe(true);
    expect(quiz.ranking(finished)[0].p).toBeCloseTo(1 / jobs.length);
  });
});

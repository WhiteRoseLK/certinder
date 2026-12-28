import { describe, expect, it } from 'vitest';
import { STAGES } from '../src/paths.js';
import { certs, certsData, jobs, questions } from './helpers.js';

describe('data/certs.json', () => {
  it('a un avertissement sur les prix', () => {
    expect(certsData.pricesDisclaimer).toBeTruthy();
  });

  it('contient des certifs aux id uniques', () => {
    expect(certs.length).toBeGreaterThanOrEqual(55);
    expect(new Set(certs.map((c) => c.id)).size).toBe(certs.length);
  });

  it.each(certs.map((c) => [c.id, c]))('%s est valide', (_id, c) => {
    expect(c.name && c.vendor).toBeTruthy();
    expect(c.url).toMatch(/^https:\/\//);
    expect(c.priceEur).toBeGreaterThanOrEqual(0);
    expect([1, 2, 3, 4]).toContain(c.level);
    expect(c.prepWeeks).toBeGreaterThan(0);
    expect(['qcm', 'pratique', 'mixte']).toContain(c.exam.format);
    expect(typeof c.exam.hours).toBe('number');
    expect(c.exam.hours).toBeGreaterThanOrEqual(0);
    expect(c.languages.length).toBeGreaterThan(0);
    expect(c).not.toHaveProperty('axes');
    if (c.priceCheck.verified) {
      expect(c.priceCheck.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(c.priceCheck.source).toMatch(/^https:\/\//);
      expect(c.priceCheck.official).toBeTruthy();
    } else {
      // Un prix non vérifié ne porte ni date ni source : il ne peut pas passer pour vérifié
      expect(c.priceCheck).toEqual({ verified: false, checkedAt: null, source: null, official: null });
    }
  });

  it('ne marque jamais vérifié un total d’abonnement estimé', () => {
    for (const c of certs.filter((x) => /abonnement/i.test(x.note ?? ''))) expect(c.priceCheck.verified).toBe(false);
  });
});

describe('data/jobs.json', () => {
  const certIds = new Set(certs.map((c) => c.id));
  const specialtyQuestions = new Map(questions.filter((q) => q.kind === 'specialty').map((q) => [q.id, q]));

  it('a une vingtaine de métiers aux id uniques, rattachés à un référentiel', () => {
    expect(jobs.length).toBeGreaterThanOrEqual(18);
    expect(new Set(jobs.map((j) => j.id)).size).toBe(jobs.length);
    for (const j of jobs) {
      expect(j.name && j.of && j.summary, j.id).toBeTruthy();
      expect(['it', 'cyber'], j.id).toContain(j.family);
      expect(j.refs.length, j.id).toBeGreaterThan(0);
      for (const ref of j.refs) expect(ref, j.id).toMatch(/^(ANSSI|ECSF|Cigref) : /);
    }
  });

  it('donne à chaque métier un parcours en trois étapes, pour chaque spécialité', () => {
    for (const j of jobs) {
      const specialties = j.specialty ? specialtyQuestions.get(j.specialty).answers.map((a) => a.specialty) : [null];
      for (const s of specialties) {
        for (const stage of STAGES) {
          const picks = j.track.filter((t) => t.stage === stage && (!t.specialty || t.specialty === s));
          expect(picks.length, `${j.id} ${s} ${stage}`).toBeGreaterThanOrEqual(1);
          expect(picks.length, `${j.id} ${s} ${stage}`).toBeLessThanOrEqual(4);
        }
      }
    }
  });

  it('justifie chaque certif d’un parcours et n’utilise que des certifs et spécialités qui existent', () => {
    for (const j of jobs)
      for (const t of j.track) {
        expect(certIds.has(t.cert), `${j.id} → ${t.cert}`).toBe(true);
        expect(STAGES).toContain(t.stage);
        expect(t.why.length, `${j.id} → ${t.cert}`).toBeGreaterThan(20);
        if (t.specialty) expect(specialtyQuestions.get(j.specialty).answers.map((a) => a.specialty)).toContain(t.specialty);
      }
  });

  it('place chaque certif du catalogue dans au moins un parcours', () => {
    const used = new Set(jobs.flatMap((j) => j.track.map((t) => t.cert)));
    for (const c of certs) expect(used.has(c.id), c.id).toBe(true);
  });
});

describe('data/questions.json', () => {
  const jobIds = new Set(jobs.map((j) => j.id));
  const jobQuestions = questions.filter((q) => q.kind === 'job');

  it('a des questions aux id uniques, dont une seule sur l’expérience', () => {
    expect(new Set(questions.map((q) => q.id)).size).toBe(questions.length);
    for (const q of questions) expect(['job', 'specialty', 'level']).toContain(q.kind);
    expect(questions.filter((q) => q.kind === 'level')).toHaveLength(1);
    expect(questions.find((q) => q.kind === 'level').text).toContain('{metier}');
    expect(questions.find((q) => q.kind === 'level').answers.map((a) => a.stage)).toEqual(STAGES);
  });

  it('a de 4 à 9 réponses par question métier (un chiffre dans le lien de partage)', () => {
    for (const q of jobQuestions) {
      expect(q.answers.length, q.id).toBeGreaterThanOrEqual(4);
      expect(q.answers.length, q.id).toBeLessThanOrEqual(9);
    }
  });

  it('n’autorise maxChoices: 2 que sur les questions métier d’affinité', () => {
    const action = new Set([
      'lenteur', 'migration', 'rancongiciel', 'connexion', 'version', 'usine', 'iso27001', 'serveurs',
      'arrivee', 'bug', 'paiement', 'automate', 'faille', 'apres-attaque', 'oracle', 'prestataire',
      'connexion-suspecte', 'regle-appliquee', 'panne-serveur',
    ]);
    expect(jobQuestions.length).toBe(43);
    for (const q of questions) {
      if (q.maxChoices === undefined) continue;
      expect(q.kind, q.id).toBe('job');
      expect(q.maxChoices, q.id).toBe(2);
      expect(action.has(q.id), q.id).toBe(false);
    }
    for (const id of action) expect(questions.find((q) => q.id === id).maxChoices, id).toBeUndefined();
    for (const q of questions.filter((x) => x.kind !== 'job')) expect(q.maxChoices, q.id).toBeUndefined();
    expect(jobQuestions.filter((q) => q.maxChoices === 2).length).toBeGreaterThanOrEqual(18);
  });

  it('rattache chaque réponse à 1 à 3 métiers qui existent : aucune réponse fourre-tout', () => {
    for (const q of jobQuestions)
      for (const a of q.answers) {
        expect(a.jobs.length, `${q.id} : ${a.label}`).toBeGreaterThanOrEqual(1);
        expect(a.jobs.length, `${q.id} : ${a.label}`).toBeLessThanOrEqual(3);
        for (const j of a.jobs) expect(jobIds.has(j), `${q.id} → ${j}`).toBe(true);
        expect(a.label).not.toMatch(/peu importe|un peu de tout|je ne sais pas|aucune idée/i);
        if (a.hint !== undefined) expect(a.hint.length, `${q.id} : ${a.label}`).toBeGreaterThan(20);
      }
  });

  it('cite chaque métier dans au moins 8 questions', () => {
    for (const j of jobIds) expect(jobQuestions.filter((q) => q.answers.some((a) => a.jobs.includes(j))).length, j).toBeGreaterThanOrEqual(8);
  });

  it('explique le jargon des réponses trop techniques', () => {
    const jargon = /BloodHound|OSPF|BGP|Sigma|KQL|IEC 62443|PCI DSS|\bexploits?\b|Terraform|Active Directory|durcissement|recette/;
    const tagged = jobQuestions.flatMap((q) => q.answers).filter((a) => jargon.test(a.label));
    expect(tagged.length).toBeGreaterThanOrEqual(5);
    for (const a of tagged) expect(a.hint, a.label).toBeTruthy();
  });

  it('pose une question de spécialité qui existe pour chaque métier qui en a une', () => {
    const ids = new Set(questions.filter((q) => q.kind === 'specialty').map((q) => q.id));
    for (const j of jobs.filter((x) => x.specialty)) expect(ids.has(j.specialty), j.id).toBe(true);
  });

  it('ne parle ni de budget ni de contraintes', () => {
    for (const q of questions) for (const a of q.answers) for (const key of ['budgetMax', 'maxWeeks', 'lang', 'format', 'axes']) expect(a).not.toHaveProperty(key);
  });
});

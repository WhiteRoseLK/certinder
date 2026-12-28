import { describe, expect, it } from 'vitest';
import { STAGES, firstPicks, pathFor } from '../src/paths.js';
import { certsById, jobs } from './helpers.js';

const job = (id) => jobs.find((j) => j.id === id);
const ids = (step) => step.picks.map((p) => p.cert.id);

describe('parcours d’un métier', () => {
  it('suit les trois étapes, dans l’ordre', () => {
    expect(pathFor(job('soc-analyst'), null, certsById).map((s) => s.stage)).toEqual(STAGES);
  });

  it('ne garde que la spécialité choisie', () => {
    const [d, c, e] = pathFor(job('cloud'), 'azure', certsById);
    expect(ids(d)).toEqual(['comptia-cloud-plus', 'az-900']);
    expect(ids(c)).toEqual(['az-104', 'terraform-associate']);
    expect(ids(e)).toEqual(['az-305', 'cka']);
  });

  it('distingue pentest web et pentest interne', () => {
    const web = pathFor(job('pentester'), 'web', certsById).at(-1);
    const infra = pathFor(job('pentester'), 'infra', certsById).at(-1);
    expect(ids(web)).toContain('oswe');
    expect(ids(web)).not.toContain('osep');
    expect(ids(infra)).toContain('osep');
    expect(ids(infra)).not.toContain('oswe');
  });

  it('filtre l’ingénieur·e sécurité par fournisseur cloud', () => {
    const azure = pathFor(job('security-engineer'), 'azure', certsById)[1];
    const aws = pathFor(job('security-engineer'), 'aws', certsById)[1];
    const gcp = pathFor(job('security-engineer'), 'gcp', certsById)[1];
    expect(ids(azure)).toEqual(['az-500']);
    expect(ids(aws)).toEqual(['aws-security-specialty']);
    expect(ids(gcp)).toEqual(['gcp-pcse']);
  });

  it('propose une variante sur site à l’architecte SI', () => {
    const onprem = pathFor(job('architect'), 'onprem', certsById);
    expect(ids(onprem[0])).toEqual(['togaf-foundation']);
    expect(ids(onprem[1])).toEqual(['archimate-foundation']);
    expect(ids(onprem[2])).toEqual(['togaf-practitioner']);
    expect(onprem.flatMap(ids)).not.toContain('aws-sap');
  });

  it('oriente le data analyst expert vers DP-600, pas DP-700', () => {
    const expert = pathFor(job('data-analyst'), null, certsById).at(-1);
    expect(ids(expert)).toContain('dp-600');
    expect(ids(expert)).not.toContain('dp-700');
  });

  it('garde tout le parcours sans spécialité choisie', () => {
    const all = pathFor(job('cloud'), null, certsById).flatMap(ids);
    expect(all).toEqual(expect.arrayContaining(['aws-saa', 'az-104', 'gcp-ace']));
  });

  it('justifie chaque certif par le métier', () => {
    for (const step of pathFor(job('auditor'), null, certsById)) for (const p of step.picks) expect(p.why).toBeTruthy();
  });

  it('commence à l’étape de l’expérience déclarée, débutant par défaut', () => {
    const path = pathFor(job('network'), null, certsById);
    expect(firstPicks(path, 'confirme').map((p) => p.cert.id)).toContain('ccna');
    expect(firstPicks(path, null).map((p) => p.cert.id)).toEqual(['comptia-network-plus']);
  });

  it('ne tient pas compte du prix', () => {
    const cheap = new Map([...certsById].map(([id, c]) => [id, { ...c, priceEur: 0 }]));
    const strip = (path) => path.map((s) => ids(s));
    expect(strip(pathFor(job('pentester'), 'web', cheap))).toEqual(strip(pathFor(job('pentester'), 'web', certsById)));
  });
});

import { readFileSync } from 'node:fs';

const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
export const certsData = load('certs.json');
export const certs = certsData.certs;
export const certsById = new Map(certs.map((c) => [c.id, c]));
export const questions = load('questions.json');
export const jobs = load('jobs.json').jobs;

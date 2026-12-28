import { spawn } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const PORT = 4199;
let server;

beforeAll(async () => {
  server = spawn('node', ['scripts/serve.mjs'], { env: { ...process.env, PORT: String(PORT) } });
  await new Promise((resolve) => server.stdout.once('data', resolve));
});
afterAll(() => server.kill());

const status = async (path) => (await fetch(`http://127.0.0.1:${PORT}${path}`)).status;

describe('serveur de dev', () => {
  it('sert les fichiers du site', async () => {
    expect(await status('/')).toBe(200);
    expect(await status('/data/certs.json')).toBe(200);
    expect(await status('/og-image.png')).toBe(200);
    expect(await status('/robots.txt')).toBe(200);
    expect(await status('/sitemap.xml')).toBe(200);
  });

  it('refuse ce qui n’est pas le site', async () => {
    expect(await status('/package.json')).toBe(403);
    expect(await status('/node_modules/vitest/package.json')).toBe(403);
    expect(await status('/.git/config')).toBe(403);
    expect(await status('/..%2F..%2Fetc%2Fpasswd')).toBe(403);
  });

  it('répond 400 à une URL mal encodée sans planter', async () => {
    expect(await status('/%E0')).toBe(400);
    expect(await status('/')).toBe(200);
  });
});

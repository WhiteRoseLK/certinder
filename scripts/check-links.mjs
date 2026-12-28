// Vérifie les URLs uniques de data/certs.json (url et priceCheck.source).
// Usage : npm run check:links
// Les 403/429 anti-bot et les timeouts sont des avertissements ; 404/410/5xx font échouer le script.
// Ce contrôle réseau n'est pas lancé en CI (voir docs/data.md).
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const TIMEOUT_MS = 15_000;
const CONCURRENCY = 6;
const USER_AGENT = 'Mozilla/5.0 (compatible; CertinderLinkCheck/1.0; +https://certinder.whiterose.fr)';

/** URLs uniques du catalogue, dans l'ordre d'apparition. Ignore les sources null. */
export function collectUrls(certs) {
  const seen = new Set();
  const urls = [];
  for (const cert of certs) {
    for (const url of [cert.url, cert.priceCheck?.source]) {
      if (!url || seen.has(url)) continue;
      seen.add(url);
      urls.push(url);
    }
  }
  return urls;
}

/**
 * Classe un résultat HTTP ou une erreur réseau.
 * - ok : 2xx / 3xx
 * - warning : 403, 429, timeout (souvent anti-bot ou réseau lent)
 * - error : 404, 410, 5xx, autres 4xx, erreurs réseau hors timeout
 */
export function classifyResult({ status = null, error = null } = {}) {
  if (error === 'timeout') return { kind: 'warning', reason: 'timeout' };
  if (error) return { kind: 'error', reason: error };
  if (status >= 200 && status < 400) return { kind: 'ok', reason: String(status) };
  if (status === 403 || status === 429) return { kind: 'warning', reason: String(status) };
  if (status === 404 || status === 410 || status >= 500) return { kind: 'error', reason: String(status) };
  return { kind: 'error', reason: String(status) };
}

function isTimeout(err) {
  return err?.name === 'TimeoutError' || err?.name === 'AbortError' || err?.cause?.name === 'TimeoutError';
}

/** GET une URL, suit les redirections, abandonne après TIMEOUT_MS. */
export async function checkUrl(url, { fetchImpl = fetch, timeoutMs = TIMEOUT_MS } = {}) {
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8',
      },
    });
    await res.body?.cancel();
    return { url, status: res.status, finalUrl: res.url, ...classifyResult({ status: res.status }) };
  } catch (err) {
    const error = isTimeout(err) ? 'timeout' : err?.cause?.code || err?.code || err?.message || 'network';
    return { url, status: null, finalUrl: null, ...classifyResult({ error }) };
  }
}

async function mapPool(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next;
      next += 1;
      out[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return out;
}

export async function checkAll(urls, options = {}) {
  return mapPool(urls, options.concurrency ?? CONCURRENCY, (url) => checkUrl(url, options));
}

function printReport(results) {
  const ok = results.filter((r) => r.kind === 'ok');
  const warnings = results.filter((r) => r.kind === 'warning');
  const errors = results.filter((r) => r.kind === 'error');

  for (const r of results) {
    const tag = r.kind === 'ok' ? 'OK' : r.kind === 'warning' ? 'WARN' : 'FAIL';
    const extra = r.finalUrl && r.finalUrl !== r.url ? ` → ${r.finalUrl}` : '';
    console.log(`${tag.padEnd(4)} ${r.reason.padEnd(8)} ${r.url}${extra}`);
  }

  console.log('');
  console.log(`${results.length} URL uniques : ${ok.length} ok, ${warnings.length} avertissement(s), ${errors.length} échec(s).`);
  if (warnings.length) {
    console.log('Avertissements (403/429 anti-bot ou timeout) : à revérifier à la main, pas des liens morts.');
  }
  if (errors.length) {
    console.log('Échecs (404/410/5xx ou erreur réseau) :');
    for (const r of errors) console.log(`  - ${r.url} (${r.reason})`);
  }
  return { ok, warnings, errors };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const certs = JSON.parse(readFileSync(new URL('../data/certs.json', import.meta.url), 'utf8')).certs;
  const urls = collectUrls(certs);
  const results = await checkAll(urls);
  const { errors } = printReport(results);
  process.exitCode = errors.length ? 1 : 0;
}

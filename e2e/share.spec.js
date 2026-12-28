import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const certs = JSON.parse(readFileSync(new URL('../data/certs.json', import.meta.url), 'utf8')).certs;
const MIN_GAP = 32;

test('aucun nom de certif ne chevauche le prix sur la carte PNG', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop');
  await page.goto('/');
  const rows = await page.evaluate(async (catalog) => {
    const { drawCard } = await import('/src/share.js');
    const job = { name: 'Ingénieur·e cloud', summary: 'Tu conçois et opères l’infrastructure cloud.' };
    const drawn = [];
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
      drawn.push({ text, x, y, font: this.font, align: this.textAlign });
      return original.call(this, text, x, y, ...rest);
    };
    try {
      return catalog.map((cert) => {
        drawn.length = 0;
        const canvas = drawCard(job, [{ cert }]);
        const ctx = canvas.getContext('2d');
        const name = drawn.find((d) => d.align === 'left' && d.font === 'bold 32px system-ui, sans-serif');
        const cost = drawn.find((d) => d.align === 'right' && d.font === '30px system-ui, sans-serif');
        ctx.font = name.font;
        ctx.textAlign = 'left';
        const nameRight = name.x + ctx.measureText(name.text).width;
        ctx.font = cost.font;
        ctx.textAlign = 'right';
        const costLeft = cost.x - ctx.measureText(cost.text).width;
        return { id: cert.id, name: name.text, cost: cost.text, gap: costLeft - nameRight };
      });
    } finally {
      CanvasRenderingContext2D.prototype.fillText = original;
    }
  }, certs);

  expect(rows).toHaveLength(certs.length);
  for (const row of rows) expect(row.gap, `${row.id} : « ${row.name} » / ${row.cost}`).toBeGreaterThanOrEqual(MIN_GAP);
});

import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const certs = JSON.parse(readFileSync(new URL('../data/certs.json', import.meta.url), 'utf8')).certs;
const MIN_GAP = 32;
const MIN_VERTICAL_GAP = 16;
const SITE_URL = 'certinder.whiterose.fr';
const DISCLAIMER = 'Prix indicatifs, à vérifier sur les sites officiels';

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

test('l’URL du site ne chevauche ni les certifs ni le footer, pour tout le catalogue', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop');
  await page.goto('/');
  const rows = await page.evaluate(
    async ({ catalog, siteUrl, disclaimer }) => {
      const { drawCard } = await import('/src/share.js');
      const job = { name: 'Ingénieur·e cloud', summary: 'Tu conçois et opères l’infrastructure cloud.' };
      const drawn = [];
      const rects = [];
      const originalText = CanvasRenderingContext2D.prototype.fillText;
      const originalRect = CanvasRenderingContext2D.prototype.fillRect;
      CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
        drawn.push({ text, x, y, font: this.font, align: this.textAlign });
        return originalText.call(this, text, x, y, ...rest);
      };
      CanvasRenderingContext2D.prototype.fillRect = function (x, y, w, h) {
        rects.push({ x, y, w, h });
        return originalRect.call(this, x, y, w, h);
      };
      const boxOf = (ctx, draw) => {
        ctx.font = draw.font;
        ctx.textAlign = draw.align;
        const metrics = ctx.measureText(draw.text);
        let left = draw.x;
        if (draw.align === 'center') left = draw.x - metrics.width / 2;
        else if (draw.align === 'right') left = draw.x - metrics.width;
        return {
          left,
          right: left + metrics.width,
          top: draw.y - metrics.actualBoundingBoxAscent,
          bottom: draw.y + metrics.actualBoundingBoxDescent,
        };
      };
      try {
        return catalog.map((cert) => {
          drawn.length = 0;
          rects.length = 0;
          const canvas = drawCard(job, [{ cert }, { cert }, { cert }]);
          const ctx = canvas.getContext('2d');
          const url = drawn.find((d) => d.text === siteUrl);
          const footer = drawn.find((d) => d.text === disclaimer);
          const lastRow = rects.filter((r) => r.h === 66).at(-1);
          const lastName = drawn.filter((d) => d.align === 'left' && d.font === 'bold 32px system-ui, sans-serif').at(-1);
          const urlBox = boxOf(ctx, url);
          const footerBox = boxOf(ctx, footer);
          const nameBox = boxOf(ctx, lastName);
          return {
            id: cert.id,
            url: url?.text ?? null,
            canvas: { w: canvas.width, h: canvas.height },
            urlBox,
            gapAfterCerts: urlBox.top - (lastRow.y + lastRow.h),
            gapAfterName: urlBox.top - nameBox.bottom,
            gapBeforeFooter: footerBox.top - urlBox.bottom,
            footerBottom: footerBox.bottom,
          };
        });
      } finally {
        CanvasRenderingContext2D.prototype.fillText = originalText;
        CanvasRenderingContext2D.prototype.fillRect = originalRect;
      }
    },
    { catalog: certs, siteUrl: SITE_URL, disclaimer: DISCLAIMER },
  );

  expect(rows).toHaveLength(certs.length);
  for (const row of rows) {
    expect(row.url, row.id).toBe(SITE_URL);
    expect(row.gapAfterCerts, `${row.id} : URL trop proche de la dernière certif`).toBeGreaterThanOrEqual(MIN_VERTICAL_GAP);
    expect(row.gapAfterName, `${row.id} : URL trop proche du nom de certif`).toBeGreaterThanOrEqual(MIN_VERTICAL_GAP);
    expect(row.gapBeforeFooter, `${row.id} : URL trop proche du footer`).toBeGreaterThanOrEqual(MIN_VERTICAL_GAP);
    expect(row.urlBox.left, row.id).toBeGreaterThan(40);
    expect(row.urlBox.right, row.id).toBeLessThan(row.canvas.w - 40);
    expect(row.urlBox.top, row.id).toBeGreaterThan(0);
    expect(row.footerBottom, row.id).toBeLessThan(row.canvas.h);
  }
});

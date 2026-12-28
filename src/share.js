import { price } from './format.js';

const W = 1080;
const H = 1080;
const ROW_LEFT = 105;
const ROW_RIGHT = W - 105;
const NAME_GAP = 40;
const NAME_FONT = 'bold 32px system-ui, sans-serif';
const META_FONT = '30px system-ui, sans-serif';
const SITE_URL = 'certinder.whiterose.fr';
const URL_FONT = 'bold 28px system-ui, sans-serif';
const DISCLAIMER_FONT = '24px system-ui, sans-serif';
const URL_Y = H - 72;
const DISCLAIMER_Y = H - 30;

/** Dessine la carte de résultat partageable (métier et premières certifs du parcours) et renvoie le canvas. */
export function drawCard(job, picks) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#ff4f81');
  bg.addColorStop(1, '#6a2cff');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 48px system-ui, sans-serif';
  ctx.fillText('🔥 Certinder · It’s a match !', W / 2, 120);
  ctx.font = '34px system-ui, sans-serif';
  ctx.fillText('Mon futur métier', W / 2, 260);
  ctx.font = 'bold 64px system-ui, sans-serif';
  const y = wrap(ctx, job.name, W / 2, 350, W - 120, 74);
  ctx.font = '30px system-ui, sans-serif';
  wrap(ctx, job.summary, W / 2, y + 70, W - 200, 40);

  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText('Mes prochaines certifs', W / 2, 700);
  picks.slice(0, 3).forEach((pick, i) => {
    const top = 740 + i * 80;
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(80, top, W - 160, 66);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'right';
    ctx.font = META_FONT;
    const cost = price(pick.cert);
    ctx.fillText(cost, ROW_RIGHT, top + 44);
    // Le nom s'arrête avant le texte de droite, mesuré, avec une marge visible
    const room = ROW_RIGHT - ctx.measureText(cost).width - NAME_GAP - ROW_LEFT;
    ctx.textAlign = 'left';
    ctx.font = NAME_FONT;
    ctx.fillText(truncate(ctx, pick.cert.name, room), ROW_LEFT, top + 44);
  });
  ctx.textAlign = 'center';
  ctx.font = URL_FONT;
  ctx.fillStyle = '#fff';
  ctx.fillText(SITE_URL, W / 2, URL_Y);
  ctx.font = DISCLAIMER_FONT;
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText('Prix indicatifs, à vérifier sur les sites officiels', W / 2, DISCLAIMER_Y);
  return canvas;
}

function truncate(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  if (ctx.measureText(ellipsis).width > maxWidth) return '';
  const chars = Array.from(text);
  while (chars.length && ctx.measureText(`${chars.join('').trimEnd()}${ellipsis}`).width > maxWidth) chars.pop();
  return chars.length ? `${chars.join('').trimEnd()}${ellipsis}` : ellipsis;
}

/** Écrit le texte sur plusieurs lignes ; renvoie l'ordonnée de la dernière ligne. */
function wrap(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y);
      line = word;
      y += lineHeight;
    } else line = test;
  }
  ctx.fillText(line, x, y);
  return y;
}

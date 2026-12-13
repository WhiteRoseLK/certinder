import { AXES } from './scoring.js';
import { radarPoints } from './radar.js';
import { price } from './format.js';

const W = 1080;
const H = 1080;

/** Dessine la carte de résultat partageable et renvoie le canvas. */
export function drawCard(profile, summary, picks) {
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
  ctx.fillText('🔥 Certinder · It’s a match !', W / 2, 110);
  ctx.font = '34px system-ui, sans-serif';
  ctx.fillText('Mon profil', W / 2, 220);
  ctx.font = 'bold 56px system-ui, sans-serif';
  wrap(ctx, summary, W / 2, 300, W - 120, 64);

  // Radar
  const cx = W / 2;
  const cy = 560;
  const radius = 150;
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  for (const level of [50, 100]) {
    polygon(ctx, radarPoints(Object.fromEntries(AXES.map((a) => [a, level])), cx, cy, radius));
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  polygon(ctx, radarPoints(profile.axes, cx, cy, radius));
  ctx.fill();

  ctx.textAlign = 'left';
  picks.forEach((pick, i) => {
    const y = 790 + i * 80;
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(80, y - 50, W - 160, 66);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText(`${i + 1}. ${truncate(ctx, pick.cert.name, W - 420)}`, 105, y - 5);
    ctx.textAlign = 'right';
    ctx.font = '30px system-ui, sans-serif';
    ctx.fillText(`${pick.match} % · ${price(pick.cert)}`, W - 105, y - 5);
    ctx.textAlign = 'left';
  });
  ctx.textAlign = 'center';
  ctx.font = '24px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText('Prix indicatifs, à vérifier sur les sites officiels', W / 2, H - 30);
  return canvas;
}

function polygon(ctx, points) {
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
}

function truncate(ctx, text, maxWidth) {
  let t = text;
  while (ctx.measureText(t).width > maxWidth && t.length > 3) t = t.slice(0, -1);
  return t === text ? t : `${t.trimEnd()}…`;
}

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
}

import { AXES, AXIS_LABELS } from './scoring.js';

const SVG = 'http://www.w3.org/2000/svg';

function svg(tag, attrs) {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

/** Coordonnées des points du radar (valeurs 0-100), partagées avec la carte canvas. */
export function radarPoints(axes, cx, cy, radius) {
  return AXES.map((axis, i) => {
    const angle = (Math.PI * 2 * i) / AXES.length - Math.PI / 2;
    const r = (radius * (axes[axis] ?? 0)) / 100;
    return { axis, angle, x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
  });
}

export function radarSvg(axes, size = 320) {
  const c = size / 2;
  const radius = size * 0.33;
  const root = svg('svg', { viewBox: `0 0 ${size} ${size}`, class: 'radar', role: 'img' });
  const title = svg('title', {});
  title.textContent = `Radar : ${AXES.map((a) => `${AXIS_LABELS[a]} ${axes[a]}`).join(', ')}`;
  root.append(title);

  for (const level of [25, 50, 75, 100]) {
    const ring = radarPoints(Object.fromEntries(AXES.map((a) => [a, level])), c, c, radius);
    root.append(svg('polygon', { points: ring.map((p) => `${p.x},${p.y}`).join(' '), class: 'radar-ring' }));
  }
  for (const p of radarPoints(Object.fromEntries(AXES.map((a) => [a, 100])), c, c, radius)) {
    root.append(svg('line', { x1: c, y1: c, x2: p.x, y2: p.y, class: 'radar-ring' }));
    const label = svg('text', {
      x: c + (radius + 22) * Math.cos(p.angle),
      y: c + (radius + 22) * Math.sin(p.angle),
      'text-anchor': 'middle',
      'dominant-baseline': 'middle',
      class: 'radar-label',
    });
    label.textContent = AXIS_LABELS[p.axis];
    root.append(label);
  }
  const shape = radarPoints(axes, c, c, radius);
  root.append(svg('polygon', { points: shape.map((p) => `${p.x},${p.y}`).join(' '), class: 'radar-shape' }));
  return root;
}

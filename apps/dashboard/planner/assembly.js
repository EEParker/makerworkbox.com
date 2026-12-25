import { positions } from './preview.js';
import { toolShape } from '../bins/tool-bin.js';
import { profiles } from '../bins/storehouse.js';

// Physical positions and rotation are shared with the 3D view. This drawing
// shows occupied cells, not the outside wall or a laser cutting path.
export function assemblyMap(plan, settings) {
  const { width, depth, placements } = positions(plan, settings);
  const { pitchX: px, pitchY: py } =
    plan.profile === 'gf' ? { pitchX: 42, pitchY: 42 } : profiles[plan.profile];
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  function element(parent, tag, attributes, text) {
    const el = document.createElementNS(ns, tag);
    for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
    if (text) el.textContent = text.replace(/[\u0000-\u001f\ufffe\uffff]/g, ' ');
    parent.append(el);
    return el;
  }
  svg.setAttribute('width', +width.toFixed(3) + 'mm');
  svg.setAttribute('height', +depth.toFixed(3) + 'mm');
  svg.setAttribute('viewBox', [0, 0, width, depth].join(' '));
  svg.setAttribute('font-family', 'system-ui,sans-serif');
  svg.setAttribute('text-anchor', 'middle');
  element(svg, 'title', {}, 'Bin layout · front at bottom · numbers match parts CSV');
  element(svg, 'rect', { width, height: depth, fill: '#f7f9f8' });
  const zone = (x, y, w, h) =>
    element(svg, 'rect', {
      x,
      y,
      width: w,
      height: h,
      fill: '#fff',
      stroke: '#899f99',
      'stroke-width': 0.5,
    });
  if (plan.profile !== 'gf' && plan.width === 10 && plan.depth === 4) {
    zone(0, 0, width, 4 * py);
    zone(0, 4 * py, 2 * py, 2 * px);
    zone(width - 2 * py, 4 * py, 2 * py, 2 * px);
    element(svg, 'text', { x: width / 2, y: 4 * py + px, fill: '#58736a', 'font-size': 5 }, 'Handle');
  } else zone(0, 0, width, depth);
  placements.forEach(({ x, y, angle, settings: s }, i) => {
    const b = plan.bins[i],
      w = b.w * px,
      h = b.d * py;
    const group = element(svg, 'g', {
      transform:
        'translate(' + (x + width / 2) + ' ' + (depth / 2 - y) + ') rotate(' + (angle ? 90 : 0) + ')',
    });
    const label = b.text.trim() || (b.tool ? 'Tool pocket' : 'Bin');
    element(group, 'title', {}, i + 1 + ' · ' + label + ' · ' + b.w + ' × ' + b.d);
    element(group, 'rect', {
      x: -w / 2 + 0.5,
      y: -h / 2 + 0.5,
      width: w - 1,
      height: h - 1,
      rx: 2.5,
      fill: b.tool ? '#e1ecfa' : '#ddf0e9',
      stroke: b.tool ? '#356598' : '#247965',
      'stroke-width': 0.4,
    });
    if (b.tool) {
      const { points, grips, radius } = toolShape(b.tool);
      const fill = '#96b9e1';
      element(group, 'polygon', {
        points: points.join(' '),
        fill,
        stroke: fill,
        'stroke-width': 2 * b.tool.clearance,
        'stroke-linejoin': 'round',
      });
      for (const [cx, cy] of grips) element(group, 'circle', { cx, cy, r: radius, fill });
    } else {
      for (const [count, axis] of [
        [s.columns, 'x'],
        [s.rows, 'y'],
      ]) {
        if (!Number.isInteger(count) || count > 100) continue;
        for (let j = 1; j < count; j++) {
          const d = j / count - 0.5;
          const ends =
            axis === 'x'
              ? { x1: d * w, x2: d * w, y1: 1 - h / 2, y2: h / 2 - 1 }
              : { y1: d * h, y2: d * h, x1: 1 - w / 2, x2: w / 2 - 1 };
          element(group, 'line', { ...ends, stroke: '#8ab6aa', 'stroke-width': 0.4 });
        }
      }
    }
    const dark = b.tool ? '#103764' : '#184d41';
    element(
      group,
      'text',
      { x: 0, y: 6, fill: dark, 'font-size': 3.2 },
      i + 1 + '  /  ' + b.w + ' × ' + b.d,
    );
    const chars = Array.from(label),
      limit = Math.floor((w - 6) / 2.8);
    const caption = chars.length <= limit ? label : chars.slice(0, limit - 1).join('') + '…';
    element(
      group,
      'text',
      {
        x: 0,
        y: 2,
        fill: dark,
        'font-weight': 650,
        'font-size': Math.min(5, (w - 5) / Array.from(caption).length),
      },
      caption,
    );
  });
  return new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' });
}

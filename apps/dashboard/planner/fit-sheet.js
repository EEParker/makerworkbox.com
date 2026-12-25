import { toolShape } from '../bins/tool-bin.js';

// A small subset of PDF: one built-in font, uncompressed ASCII drawing instructions,
// and one to four US Letter pages. No file names, image data or user text enter the stream.
function documentBytes(pages) {
  const ids = pages.map((_, i) => 4 + 2 * i);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count ' +
      pages.length +
      ' /Kids [' +
      ids.map((id) => id + ' 0 R').join(' ') +
      '] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  pages.forEach(({ media, commands }, i) => {
    objects.push(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' +
        media +
        '] /Resources << /Font << /F 3 0 R >> >> /Contents ' +
        (ids[i] + 1) +
        ' 0 R >>',
      '<< /Length ' + commands.length + ' >>\nstream\n' + commands + 'endstream',
    );
  });
  const offsets = [];
  let pdf = '%PDF-1.4\n';
  for (const [i, obj] of objects.entries()) {
    offsets.push(String(pdf.length).padStart(10, '0') + ' 00000 n \n');
    pdf += i + 1 + ' 0 obj\n' + obj + '\nendobj\n';
  }
  const xref = pdf.length;
  pdf +=
    'xref\n0 ' +
    (objects.length + 1) +
    '\n0000000000 65535 f \n' +
    offsets.join('') +
    'trailer\n<< /Size ' +
    (objects.length + 1) +
    ' /Root 1 0 R >>\nstartxref\n' +
    xref +
    '\n%%EOF\n';
  return new TextEncoder().encode(pdf);
}
const n = (value) => value.toFixed(4);
const poly = (points) =>
  points.map(([x, y], i) => n(x) + ' ' + n(y) + (i ? ' l' : ' m')).join('\n') + ' h';
function circle([x, y], r) {
  return poly(
    Array.from({ length: 96 }, (_, i) => [
      x + Math.cos((i * Math.PI) / 48) * r,
      y + Math.sin((i * Math.PI) / 48) * r,
    ]),
  );
}
export function fitSheet(tool) {
  const { points, grips, radius } = toolShape(tool);
  const extent = (k) =>
    2 *
    Math.max(
      ...points.map((p) => Math.abs(p[k]) + tool.clearance),
      ...grips.map((p) => Math.abs(p[k]) + radius),
    );
  const landscape = extent(0) >= extent(1);
  const [w, h] = landscape ? [279.4, 215.9] : [215.9, 279.4];
  const width = w - 30,
    height = h - 60;
  const cols = extent(0) + 2 <= width ? 1 : 2,
    rows = extent(1) + 2 <= height ? 1 : 2;
  const pages = [];
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const dx = (0.5 * (cols - 1) - i) * (width - 10),
        dy = (0.5 * (rows - 1) - j) * (height - 10);
      const commands = [
        'q 2.83464567 0 0 -2.83464567 0 ' + (landscape ? 612 : 792) + ' cm',
        '1 j',
        '0.08 0.2 0.18 rg',
      ];
      const text = (x, y, size, label) =>
        commands.push(
          'BT /F ' + size + ' Tf 1 0 0 -1 ' + n(x) + ' ' + n(y) + ' Tm (' + label + ') Tj ET',
        );
      text(15, 16, 5, 'Maker Workbox   /   Pocket fit check');
      text(
        15,
        23,
        3.3,
        'Tool ' +
          tool.width +
          ' x ' +
          tool.length +
          ' mm     Depth ' +
          tool.depth +
          ' mm     Clearance ' +
          tool.clearance +
          ' mm per side',
      );
      text(w - 55, 16, 3.5, 'Row ' + (j + 1) + '/' + rows + '    Col ' + (i + 1) + '/' + cols);
      commands.push(
        '0.58 G 0.15 w 15 30 ' + n(width) + ' ' + n(height) + ' re S',
        'q 15 30 ' + n(width) + ' ' + n(height) + ' re W n',
        '1 0 0 1 ' + n(w / 2 + dx) + ' ' + n(h / 2 + dy) + ' cm',
        '0.75 0.88 0.85 rg 0.75 0.88 0.85 RG',
      );
      commands.push(n(tool.clearance * 2) + ' w', poly(points), tool.clearance ? 'B' : 'f');
      for (const grip of grips) commands.push(circle(grip, radius), 'f');
      commands.push('0 G 0.2 w', poly(points), 'S', 'Q');
      if (cols * rows > 1) {
        commands.push('0 G 0.2 w');
        const mark = (x, y) =>
          commands.push(
            n(x - 2) +
              ' ' +
              n(y) +
              ' m ' +
              n(x + 2) +
              ' ' +
              n(y) +
              ' l ' +
              n(x) +
              ' ' +
              n(y - 2) +
              ' m ' +
              n(x) +
              ' ' +
              n(y + 2) +
              ' l S',
          );
        if (cols === 2) for (const y of [35, h - 35]) mark(i ? 20 : w - 20, y);
        if (rows === 2) for (const x of [20, w - 20]) mark(x, j ? 35 : h - 35);
      }
      text(
        15,
        h - 23,
        3.2,
        'Black line = tool. Shading = pocket. ' +
          (cols * rows > 1
            ? 'Overlap pages by 10 mm and align crosses.'
            : 'Place the tool on the outline to check the size.'),
      );
      commands.push('0 G 0.25 w 15 ' + n(h - 16) + ' m 115 ' + n(h - 16) + ' l S');
      for (let k = 15; k <= 115; k += 10)
        commands.push(k + ' ' + n(h - 17.5) + ' m ' + k + ' ' + n(h - 14.5) + ' l S');
      text(120, h - 15, 3.2, '100 mm    Print at actual size.');
      commands.push('Q');
      pages.push({ media: landscape ? '792 612' : '612 792', commands: commands.join('\n') + '\n' });
    }
  return documentBytes(pages);
}

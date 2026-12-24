import create from '../lib/openscad/openscad.js';
import { generate, previewOnly, sources, attribution } from './case-model.js';
import { make3mf } from '../three-mf.js';

async function get(url, binary = false) {
  const r = await fetch(url);
  if (!r.ok) throw Error('Could not load the case libraries.');
  return binary ? new Uint8Array(await r.arrayBuffer()) : r.text();
}
const files = Promise.all(sources.map(async (n) => [n, await get('./models/' + n)])).then(
  Object.fromEntries,
);
let font;
self.onmessage = async ({ data: { s, part, insert } }) => {
  try {
    const log = [],
      print = (line) => log.push(line);
    const text = s.label && (part === 'label' || previewOnly(part));
    const [engine, models, typeface] = await Promise.all([
      create({ print, printErr: print }),
      files,
      text ? (font ??= get('/labels/engine/roboto-condensed-latin-700-normal.ttf', true)) : null,
    ]);
    postMessage({ stage: 'Rendering' });
    const result = generate(engine, models, typeface, s, part, log, insert);
    if (!previewOnly(part)) {
      postMessage({ stage: 'Packaging' });
      result.project = make3mf(result.mesh, attribution);
    }
    postMessage(
      result,
      result.project ? [result.mesh.buffer, result.project.buffer] : [result.mesh.buffer],
    );
  } catch (error) {
    postMessage({ error: error.message });
  }
};

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import pins from './source-pins.json' with { type: 'json' };

const dir = new URL('../artifacts/engine/', import.meta.url);
export const digests = {
  'openscad.js': '266d025d4ee056356bc4f152c6e3f72fefc40fc6355a828ab0be6af31b8859a4',
  'openscad.wasm': 'cc0e233d6c4d35fb668110774369b842ce3cf73b92d04b86baada96c978fcd2c',
};
export async function engine(install = false) {
  const files = {};
  if (install) mkdirSync(dir, { recursive: true });
  for (const [name, digest] of Object.entries(digests)) {
    const path = new URL(name, dir);
    const cached = existsSync(path);
    if (!cached && !install) throw Error('Missing ' + name + '. Run node tools/engine.mjs in the generator directory.');
    let data;
    if (cached) data = readFileSync(path);
    else {
      const response = await fetch('https://raw.githubusercontent.com/' + pins.SCADLite + '/libs/' + name,
        { signal: AbortSignal.timeout(90000) });
      if (!response.ok) throw Error(name + ' download failed: ' + response.status);
      data = new Uint8Array(await response.arrayBuffer());
    }
    if (createHash('sha256').update(data).digest('hex') !== digest)
      throw Error('Unexpected SCADLite artifact: ' + name);
    if (!cached) writeFileSync(path, data, { flag: 'wx' });
    files[name] = data;
  }
  return files;
}
if (import.meta.main) await engine(true);

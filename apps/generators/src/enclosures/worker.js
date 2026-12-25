import { compile, Engine } from '../lib/openscad/engine.js';
import { unzipSync } from '../lib/fflate.js';
import { make3mf } from '../three-mf.js';
import { credit, design, program } from './model.js';
self.onmessage = async ({ data: input }) => {
  try {
    const model = design(input);
    const [wasm, response] = await Promise.all([compile(), fetch('./boards.zip')]);
    if (!response.ok) throw Error('Could not load the board library.');
    const engine = new Engine(wasm);
    const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
    for (const [path, file] of Object.entries(files)) engine.files.set('/' + path, file);
    const path = '/enclosure.scad';
    engine.files.set(path, new TextEncoder().encode(program(model)));
    const { json, data } = engine.request({ op: 'export', format: 'binstl', path });
    const problem = json.log.find((l) => l.kind !== 'echo' && /error|warning/i.test(l.text));
    if (problem || !json.ok || !data?.byteLength)
      throw Error(problem?.text || 'Could not build this case.');
    if (input.part !== 'assembly' && !json.summary?.closed)
      throw Error('The case has an open surface. Check the opening dimensions.');
    const mesh = new Uint8Array(data);
    const project = input.part === 'assembly' ? null : make3mf(mesh, credit);
    postMessage(
      {
        mesh,
        project,
        previewOnly: input.part === 'assembly',
        name: input.board + '-' + input.part,
        summary: json.summary,
      },
      project ? [mesh.buffer, project.buffer] : [mesh.buffer],
    );
  } catch (err) {
    postMessage({ error: err.message });
  }
};

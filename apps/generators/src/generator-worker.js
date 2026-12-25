import create from './lib/openscad/openscad.js';
import { render } from './model.js';
import { make3mf } from './three-mf.js';
export function generator(name, template) {
  self.onmessage = async ({ data }) => {
    try {
      const start = performance.now();
      const run = async (source, files = {}) => {
        const warnings = [],
          print = (line) => {
            if (/WARNING|\bERROR|can't open|not found/i.test(line)) warnings.push(line);
          };
        const engine = await create({ print, printErr: print });
        for (const [filename, bytes] of Object.entries(files)) engine.FS.writeFile(filename, bytes);
        const mesh = render(engine, source, {}, () => ({}));
        if (warnings.length)
          throw Error('Could not read the complete model. Check the file and dimensions.');
        return mesh;
      };
      const result = await template(data, run);
      const finish = performance.now(),
        project = make3mf(result.mesh, 'Maker Workbox · ' + name);
      postMessage(
        {
          ...result,
          name,
          project,
          geometryMs: finish - start,
          packagingMs: performance.now() - finish,
        },
        [result.mesh.buffer, project.buffer],
      );
    } catch (e) {
      postMessage({ error: e.message });
    }
  };
}

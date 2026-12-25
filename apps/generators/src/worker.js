import { colors } from './colors.js';
import { render } from './model.js';
import createOpenSCAD from './lib/openscad/openscad.js';
import { make3mf } from './three-mf.js';

import { storehouse } from './storehouse.js';
const isCase = new URL(location.href).searchParams.get('model') === 'storehouse';
const cup = fetch(isCase ? './storehouse.scad' : './lib/bin.scad').then((response) => {
  if (!response.ok) throw Error('Could not load the bin model.');
  return response.text();
});

self.onmessage = async ({ data }) => {
  const log = [];
  try {
    const start = performance.now();
    const [scad, source] = await Promise.all([
      createOpenSCAD({ print: (s) => log.push(s), printErr: (s) => log.push(s) }),
      cup,
    ]);
    postMessage({ stage: 'Rendering bin…' });
    const ready = performance.now();
    const mesh = render(scad, source, data, isCase ? storehouse : undefined);
    if (log.some((line) => /^ERROR:|Status:\s+(?!NoError)\w+/.test(line)))
      throw Error('Geometry check failed.');
    const rendered = performance.now();
    let project;
    const palette = colors(data, isCase);
    // Case previews only draw triangles. Never build an archive for each placement.
    if (data.interior === true) {
      const preview = palette?.accent
        ? await (await import('./colored-3mf.js')).filamentMeshes(mesh, palette)
        : undefined;
      const stats = {
        setupMs: ready - start,
        geometryMs: rendered - ready,
        materialsMs: performance.now() - rendered,
        packagingMs: 0,
        projectBytes: 0,
      };
      postMessage({ mesh, preview, stats }, [mesh.buffer, ...(preview ?? []).map((a) => a.buffer)]);
      return;
    }
    postMessage({ stage: 'Packaging 3MF…' });
    const preview = palette?.frame ? [] : undefined;
    try {
      project = palette
        ? await (await import('./colored-3mf.js')).colored3mf(mesh, palette, data.printer, preview)
        : make3mf(mesh);
    } catch (error) {
      if (palette) throw error;
      console.warn(error);
      postMessage({ mesh, packagingError: true }, [mesh.buffer]);
      return;
    }
    const stats = {
      setupMs: ready - start,
      geometryMs: rendered - ready,
      packagingMs: performance.now() - rendered,
      projectBytes: project.length,
    };
    postMessage({ mesh, project, stats, preview }, [
      mesh.buffer,
      project.buffer,
      ...(preview ?? []).map((a) => a.buffer),
    ]);
  } catch (e) {
    console.error(e, log.slice(-12));
    postMessage({ error: e.message || 'Render failed. Try a smaller bin.' });
  }
};

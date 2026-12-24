import { renderer, validate } from './render.js';
import { project } from './project.js';
async function asset(path) {
  const r = await fetch(path);
  if (!r.ok) throw Error('Unable to load ' + path + '. Reload GridClick and try again.');
  return /\.(wasm|zip)$/.test(path) ? new Uint8Array(await r.arrayBuffer()) : r.json();
}
let render, profiles, schema;
self.onmessage = async ({ data: { settings, action, engine } }) => {
  const start = performance.now();
  // Count completed work units: planning, meshes, exported plates, then display.
  let total;
  const progress = (message, meshes, count, segments) => {
    if (count) total = 2 + count + (action === 'export' ? segments : 0);
    postMessage({ progress: message, done: 1 + (meshes || 0), total });
  };
  try {
    schema ??= await asset('./settings.json');
    const s = validate(action, settings, schema);
    render ??= renderer(
      () => asset('./model.zip'),
      schema,
      () => asset('./gridclick.wasm'),
    );
    const begin = performance.now();
    const state = await render(s, progress, engine);
    const stats = state.stats;
    stats.steps.unshift({ stage: 'Prepare models', ms: begin - start });
    Object.assign(stats, {
      settings: s,
      action,
      requested: engine,
      startedAt: new Date(performance.timeOrigin + start).toISOString(),
      segments: state.segments,
    });
    const pack = performance.now();
    if (action === 'export') {
      const stepStart = stats.steps.length;
      profiles ??= await asset('./printers.json');
      state.project = project(state, s, schema.printers, profiles, (message, plate) =>
        progress(message, state.models.length + plate),
      );
      state.plates = state.selected;
      stats.projectBytes = state.project.size;
      stats.packagingMs = performance.now() - pack;
      const measured = stats.steps.slice(stepStart).reduce((sum, row) => sum + row.ms, 0);
      stats.steps.push({
        stage: '3MF setup and metadata',
        ms: Math.max(0, stats.packagingMs - measured),
      });
    }
    stats.workerMs = performance.now() - start;
    postMessage({ state });
  } catch (error) {
    console.error(error);
    postMessage({
      segments: error.segments,
      error: error.message || 'Rendering failed. Try a smaller split area or a single segment.',
    });
  }
};

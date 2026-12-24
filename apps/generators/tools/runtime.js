import pins from './pins.js';

let compiled;
async function load(name) {
  const response = await fetch(pins.base + name, {
    integrity: pins.integrity[name],
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  });
  if (!response.ok) throw Error('OpenSCAD download failed (HTTP ' + response.status + ')');
  return response.arrayBuffer();
}

async function loadFactory() {
  const bytes = await load('openscad.js');
  const url = URL.createObjectURL(new Blob([bytes], { type: 'text/javascript' }));
  try {
    return (await import(url)).default;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function compile() {
  if (import.meta.url.startsWith('file:')) {
    const { readFile } = await import('node:fs/promises');
    return [(await import('./openscad.js')).default,
      await WebAssembly.compile(await readFile(new URL('./openscad.wasm', import.meta.url)))];
  }
  return Promise.all([loadFactory(), load('openscad.wasm').then(bytes => WebAssembly.compile(bytes))]);
}

// Share compilation, never the mutable filesystem or the terminated CLI instance.
export default async function createOpenSCAD(options = {}) {
  const [OpenSCAD, module] = await (compiled ??= compile().catch(error => {
    compiled = undefined;
    throw error;
  }));
  return OpenSCAD({
    noInitialRun: true,
    ...options,
    instantiateWasm(imports, receive) {
      const instance = new WebAssembly.Instance(module, imports);
      receive(instance, module);
      return instance.exports;
    }
  });
}

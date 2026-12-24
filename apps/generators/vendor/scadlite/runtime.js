import OpenSCAD from './openscad.js';

let compiled;

async function compile() {
  const url = new URL('./openscad.wasm', import.meta.url);
  if (url.protocol === 'file:' && typeof process !== 'undefined' && process.versions?.node) {
    const { readFile } = await import('node:fs/promises');
    return WebAssembly.compile(await readFile(url));
  }
  const response = await fetch(url);
  if (!response.ok) throw Error('OpenSCAD download failed (HTTP ' + response.status + ')');
  if (WebAssembly.compileStreaming && response.headers.get('content-type') === 'application/wasm')
    return WebAssembly.compileStreaming(response);
  return WebAssembly.compile(await response.arrayBuffer());
}

// Share compilation, never the mutable filesystem or the terminated CLI instance.
export default async function createOpenSCAD(options = {}) {
  const module = await (compiled ??= compile().catch(error => {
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

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';

const out = 'dist/bins/sources/';
mkdirSync(out, { recursive:true });
cpSync('notices', 'dist/bins/notices', {recursive:true});
const files = {};
const add = path => { files[path] = readFileSync(path); };
for (const path of ['LICENSE','package.json','package-lock.json','build.mjs',
  'storehouse-form.html','rust/Cargo.toml','rust/Cargo.lock','tools/licenses.mjs',
  'tools/runtime.js','tools/engine.mjs','tools/profiles.mjs','tools/samples.mjs','tools/source-pins.json','tools/sources.ps1']) add(path);
for (const dir of ['src','scad','rust/src','gridclick','vendor','notices']) {
  for (const name of readdirSync(dir,{recursive:true})) {
    const path = dir + '/' + name.replaceAll('\\','/');
    if (/\.(?:js|rs|scad|css|html|json|txt)$|\/LICENSE$/.test(path)) add(path);
  }
}
files['BUILD.txt'] = strToU8(`Use Node 24.2 or later, npm, Rust and the wasm32-unknown-unknown target.
Run npm ci, node tools/engine.mjs and npm run build in this directory.
The installer fetches two unchanged OpenSCAD artifacts from the SCADLite
revision in tools/source-pins.json and checks both SHA-256 digests.
For engine sources and build instructions see the adjacent source index. Serve dist as the site root and open /bins/ or /gridclick/.
Read notices/NOTICE.txt and LICENSE for the applicable terms.
`);
writeFileSync(out+'workshop.zip',zipSync(files));
const refs = JSON.parse(readFileSync('tools/source-pins.json'));
const links = Object.entries(refs).map(([name,pin]) => {
  const [owner,repo,revision] = pin.split('/');
  const upstream = 'https://github.com/'+owner+'/'+repo+'/archive/'+revision+'.zip';
  const archive = name+'.zip';
  const local = name !== 'SCADLite' && existsSync('artifacts/sources/'+archive);
  if (local) {
    const data = readFileSync('artifacts/sources/'+archive);
    if (!data.includes(Buffer.from(repo+'-'+revision+'/'))) throw Error('Unexpected source for '+repo);
    // Keep the original archives intact. They are separate downloads, never
    // fetched by the CAD worker or appended to a generated project.
    if (data.length <= 24*1024*1024) writeFileSync(out+archive,data);
    else {
      const half = Math.ceil(data.length/2);
      writeFileSync(out+archive+'.1',data.subarray(0,half));
      writeFileSync(out+archive+'.2',data.subarray(half));
      return '<li><button data-archive="'+archive+'">'+name+' source ZIP</button> · <a href="'+upstream+'">Upstream archive</a></li>';
    }
  }
  return '<li><a href="'+(local ? './'+archive : upstream)+'">'+name+' source ZIP</a></li>';
});
writeFileSync(out+'index.html', `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Workshop source downloads</title>
<style>body{max-width:700px;margin:5vh auto;padding:1rem;font:16px/1.6 system-ui;color:#173431}a,button{color:#086651}button{font:inherit;border:0;padding:0;background:none;text-decoration:underline;cursor:pointer}li{padding:6px}</style>
<h1>Workshop source downloads</h1>
<a href="./workshop.zip">Workshop source and build scripts</a> · <a href="../notices/NOTICE.txt">Notices</a>
<h2>OpenSCAD 2026.06.04</h2>
<p>The engine reports commit d30e3e07 and Emscripten 4.0.10. The WASM build archive contains the upstream port tools. SCADLite supplies the prebuilt module and JavaScript glue. Its archive includes those exact artifacts. The OpenSCAD and WASM port archives provide engine source and build scripts. The original build flags are undocumented, so rebuilding may produce different bytes.</p>
<ul>${links.join('\n')}</ul>
<p>Place Clipper2, manifold, mimalloc and sanitizers-cmake under the paths in OpenSCAD’s .gitmodules. See scripts/wasm-base-docker-run.sh for the build commands.</p>
<p role="status"></p>
<script>
for (const button of document.querySelectorAll('button')) button.onclick = async () => {
  const name = button.dataset.archive, status = document.querySelector('[role=status]');
  button.disabled = true;
  status.textContent = 'Preparing ' + name;
  try {
    const parts = await Promise.all([1,2].map(async i => {
      const response = await fetch('./'+name+'.'+i);
      if (!response.ok) throw Error();
      return response.blob();
    }));
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(parts,{type:'application/zip'}));
    link.download = name;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    status.textContent = '';
  } catch { status.textContent = 'Download failed. Use the upstream archive link.'; }
  finally { button.disabled = false; }
};
</script></html>`);

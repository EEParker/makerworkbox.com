import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';

const {commit} = JSON.parse(readFileSync('../cad/dist/version.json','utf8'));
const repo = 'https://github.com/MakerWorkbox/makerworkbox-scad';
const revision = repo + '/tree/' + commit;
const about = 'dist/bins/about.html';
writeFileSync(about, readFileSync(about,'utf8').replaceAll(repo + '">Source', revision + '">Source'));
const out = 'dist/bins/sources/';
mkdirSync(out, { recursive:true });
cpSync('notices', 'dist/bins/notices', {recursive:true});
const files = {};
const add = path => { files[path] = readFileSync(path); };
for (const path of ['LICENSE','package.json','package-lock.json','build.mjs',
  'storehouse-form.html','tape-fields.html','rust/Cargo.toml','rust/Cargo.lock','tools/licenses.mjs',
  'tools/profiles.mjs','tools/samples.mjs','tools/bins.mjs']) add(path);
for (const dir of ['src','scad','rust/src','gridclick','vendor','notices']) {
  for (const name of readdirSync(dir,{recursive:true})) {
    const path = dir + '/' + name.replaceAll('\\','/');
    if (/\.(?:js|rs|scad|css|html|json|txt)$|\/LICENSE$/.test(path)) add(path);
  }
}
files['BUILD.txt'] = strToU8(`Use Node 24.2 or later, npm, Rust and the wasm32-unknown-unknown target.
Put engine.js, engine.wasm and openscad.js of makerworkbox-scad into ../cad/dist/engine. Its
source is linked in the adjacent source index.
Run npm ci and npm run build in this directory. Serve dist as the site root and open /bins/ or /gridclick/.
Read notices/NOTICE.txt and LICENSE for the applicable terms.
`);
writeFileSync(out+'workshop.zip',zipSync(files));
writeFileSync(out+'index.html', `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Workshop source downloads</title>
<style>body{max-width:700px;margin:5vh auto;padding:1rem;font:16px/1.6 system-ui;color:#173431}a{color:#086651}li{padding:6px}</style>
<h1>Workshop source downloads</h1>
<ul>
<li><a href="./workshop.zip">Workshop source and build scripts</a></li>
<li><a href="${revision}">OpenSCAD engine and CAD editor</a>. The README has the build steps.</li>
<li><a href="../notices/NOTICE.txt">Notices</a></li>
</ul></html>`);

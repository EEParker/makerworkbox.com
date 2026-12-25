import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { zipSync, strToU8 } from '../generators/node_modules/fflate/esm/index.mjs';
export function packageBoards() {
  const root = 'apps/sbc/source/';
  const sources = {};
  for (const f of readdirSync(root, { recursive: true })) {
    const name = f.replaceAll('\\', '/');
    if (!/\.(scad|cfg|dxf)$|(^|\/)LICENSE$/i.test(name)) continue;
    sources[name] = new Uint8Array(readFileSync(root + f));
  }
  const builder = 'SBC_Case_Builder',
    framework = 'SBC_Model_Framework';
  const link = (repo, path) =>
    'https://github.com/hominoids/' +
    repo +
    '/tree/' +
    execFileSync('git', ['-C', root + path, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const links = [link(builder, '.'), link(framework, framework)];
  sources['SOURCES.txt'] = strToU8(
    'SBC Case Builder and SBC Model Framework by Edward A. Kisiel. GPL v3 or later.\n' +
      links.join('\n'),
  );
  // The engine resolves relative DXF imports from heatsink.scad in lib/.
  const drawing = 'lib/heatsinks/rpi5_oem.dxf';
  const file = sources[framework + '/' + drawing];
  if (!file) throw Error('Missing Raspberry Pi 5 cooler. Initialize both SBC submodules.');
  sources[framework + '/lib/' + drawing] = file;
  writeFileSync('dist/bins/enclosures/boards.zip', zipSync(sources));
}

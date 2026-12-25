import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';

test('all dashboard destinations and bundled assets resolve locally', () => {
  const home = readFileSync('dist/index.html', 'utf8');
  const routes = Array.from(home.matchAll(/data-app="([^"]+)"/g), m => m[1]);
  assert.deepEqual(routes.sort(), ['/bins/', '/bins/about.html', '/bins/cases/', '/bins/enclosures/', '/bins/storehouse.html',
    '/cad/?embed=site', '/cut-optimizer/', '/gridclick/', '/labels/']);
  const manifest = JSON.parse(readFileSync('dist/site.webmanifest'));
  assert.deepEqual(readFileSync('dist/cad/icon.svg'), readFileSync('apps/cad/source/app/public/icon.svg'));
  assert.ok(home.includes('src="/mark.svg"'));
  assert.deepEqual(readFileSync('dist/mark.svg'), readFileSync('docs/logos/makerworkbox-transparent.svg'));
  const icons = ['/favicon.ico','/favicon-32.png','/favicon.svg','/apple-touch-icon.png','/site.webmanifest'];
  for (const asset of [...icons, ...manifest.icons.map(icon => icon.src)])
    assert.ok(statSync('dist' + asset).size > 0, asset);
  // The SCAD editor ships with relative assets and a local theme override.
  const editor = readFileSync('dist/cad/index.html', 'utf8');
  for (const [, asset] of editor.matchAll(/(?:src|href)="(\.\/[^"]+)"/g))
    assert.ok(statSync('dist/cad/' + asset).isFile(), asset);
  const revision = execFileSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
  assert.ok(readFileSync('dist/bins/about.html', 'utf8').includes('https://github.com/MakerWorkbox/makerworkbox.com/tree/' + revision));
  assert.deepEqual(readFileSync('dist/bins/LICENSE.txt'), readFileSync('LICENSE'));
  assert.match(readFileSync('dist/cad/licenses.txt', 'utf8'), /GNU AFFERO GENERAL PUBLIC LICENSE/);
  const link = execFileSync('git', ['ls-files', '--stage', 'apps/cad/source'], { encoding: 'utf8' });
  const pin = link.match(/^160000 ([a-f0-9]{40}) /)?.[1];
  assert.ok(pin, 'SCAD must be a pinned Git submodule');
  assert.equal(JSON.parse(readFileSync('apps/cad/dist/version.json')).commit, pin);
  assert.ok(!existsSync('dist/cad/source.zip'));
  assert.ok(readFileSync('dist/bins/about.html','utf8').includes('https://github.com/MakerWorkbox/makerworkbox-scad/tree/' + pin));
  assert.ok(readFileSync('dist/bins/lib/openscad/engine.wasm').equals(
    readFileSync('apps/cad/source/wasm/dist/engine.wasm')));

  for (const route of ['/', ...routes].filter(route => !route.startsWith('/cad/'))) {
    const path = 'dist' + route + (route.endsWith('/') ? 'index.html' : '');
    const html = readFileSync(path, 'utf8');
    for (const icon of icons) assert.ok(html.includes('href="' + icon + '"'), path + ' ' + icon);
    if (['/labels/', '/cut-optimizer/'].includes(route)) {
      for (const [, asset] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
        const url = new URL(asset, 'http://localhost' + route);
        assert.ok(icons.includes(asset) || url.pathname.startsWith(route), asset);
        assert.ok(statSync('dist' + url.pathname).isFile(), asset);
      }
    }
  }
  assert.match(readFileSync('dist/labels/licenses.txt', 'utf8'), /Cullenect/);
});

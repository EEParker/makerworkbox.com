import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

test('all six dashboard destinations and bundled assets resolve locally', () => {
  const home = readFileSync('dist/index.html', 'utf8');
  const routes = Array.from(home.matchAll(/data-app="([^"]+)"/g), m => m[1]);
  assert.deepEqual(routes.sort(), ['/bins/', '/bins/about.html', '/bins/storehouse.html',
    '/cut-optimizer/', '/gridclick/', '/labels/']);
  const manifest = JSON.parse(readFileSync('dist/site.webmanifest'));
  const icons = ['/favicon.ico','/favicon-32.png','/favicon.svg','/apple-touch-icon.png','/site.webmanifest'];
  for (const asset of [...icons, ...manifest.icons.map(icon => icon.src)])
    assert.ok(statSync('dist' + asset).size > 0, asset);
  for (const route of ['/', ...routes]) {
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

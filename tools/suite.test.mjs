import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

test('all six dashboard destinations and bundled assets resolve locally', () => {
  const home = readFileSync('dist/index.html', 'utf8');
  const routes = Array.from(home.matchAll(/data-app="([^"]+)"/g), m => m[1]);
  assert.deepEqual(routes.sort(), ['/bins/', '/bins/credits.html', '/bins/storehouse.html',
    '/cut-optimizer/', '/gridclick/', '/labels/']);
  for (const route of routes) {
    const path = 'dist' + route + (route.endsWith('/') ? 'index.html' : '');
    const html = readFileSync(path, 'utf8');
    if (['/labels/', '/cut-optimizer/'].includes(route)) {
      for (const [, asset] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
        const url = new URL(asset, 'http://localhost' + route);
        assert.ok(url.pathname.startsWith(route), asset);
        assert.ok(statSync('dist' + url.pathname).isFile(), asset);
      }
    }
  }
  assert.match(readFileSync('dist/labels/licenses.txt', 'utf8'), /Cullenect/);
});

import { readFileSync, writeFileSync } from 'node:fs';

const read = path => readFileSync(path, 'utf8').trim();
const sections = [
  read('../NOTICE'),
  read('../LICENSE'),
  'Cullenect Labels\n' + read('../scad/LICENSE.upstream'),
];
for (const name of ['react', 'react-dom', 'scheduler', 'three', 'tailwindcss']) {
  const root = 'node_modules/' + name;
  const version = JSON.parse(read(root+'/package.json')).version;
  sections.push(name + ' ' + version + '\n' + read(root+'/LICENSE'));
}
const bundled = read('node_modules/three/examples/jsm/libs/fflate.module.js');
if (!bundled.includes('version 0.8.2')) throw Error('Review the fflate license for the new Three.js loader');
sections.push('fflate 0.8.2 (Three.js loader)\n' + read('fflate-LICENSE.txt'));
writeFileSync('dist/licenses.txt', sections.join('\n\n------------------------------\n\n')+'\n');

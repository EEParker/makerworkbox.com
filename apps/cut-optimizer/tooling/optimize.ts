import { readFile, writeFile } from 'node:fs/promises';
import { optimize } from '../src/engine.ts';
const [input,output] = process.argv.slice(2);
if (!input) { console.error('Usage: npm run optimize -- PROJECT.json [RESULT.json]'); process.exit(1); }
try {
  const result = optimize(JSON.parse(await readFile(input,'utf8')));
  const text = JSON.stringify(result,null,2);
  if(output) await writeFile(output,text); else console.log(text);
  if(result.unplaced.length) process.exitCode=2;
} catch(error) { console.error(error instanceof Error ? error.message : error); process.exitCode=1; }

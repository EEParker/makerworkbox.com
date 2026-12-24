import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cutMeasurements} from '../src/cutMeasurements.ts';
import type {Layout} from '../src/engine.ts';

test('cut dimensions use the current blank edge and preserve combined-panel kerf',()=>{
 const layout:Layout={instance:'s:1',stock:{id:'s',label:'Sheet',material:'Wood',grain:'length',thickness:18,length:1000,width:600,quantity:1},placements:[],free:[],cuts:[
  {axis:'x',at:607,from:5,to:595,kerf:2},
  {axis:'x',at:305,from:5,to:595,kerf:2},
  {axis:'x',at:809,from:5,to:595,kerf:2},
  {axis:'y',at:105,from:609,to:809,kerf:2},
 ]};
 const measurements=cutMeasurements(layout,5);
 assert.deepEqual(measurements.map(m=>m.distance),[602,300,200,100]);
 assert.equal(measurements[0].distance,300+2+300);
 assert.equal(measurements[2].blank.source,'cut 1, right remainder');
 assert.equal(measurements[3].blank.source,'cut 3, left piece');
 assert.equal(measurements[3].datum,'bottom');
});
import {sharedCutMeasurements} from '../src/cutMeasurements.ts';

test('adjoining collinear crosscuts share one measurement without changing the cut plan',()=>{
 const layout:Layout={instance:'s:1',stock:{id:'s',label:'Sheet',material:'Wood',grain:'length',thickness:12,length:1000,width:600,quantity:1},placements:[],free:[],cuts:[
  {axis:'y',at:100,from:0,to:1000,kerf:2},
  {axis:'y',at:202,from:0,to:1000,kerf:2},
  {axis:'x',at:300,from:0,to:100,kerf:2},
  {axis:'x',at:300,from:102,to:202,kerf:2},
  {axis:'x',at:602,from:0,to:100,kerf:2},
 ]};
 const groups=sharedCutMeasurements(layout,0);
 assert.equal(groups.length,4);
 assert.deepEqual(groups.find(g=>g.indices.length===2)?.indices,[2,3]);
 assert.equal(layout.cuts.length,5);
 assert.equal(groups.filter(g=>g.measurement.distance===300).length,2,'Same size at another position stays labeled');
});
import {needsInteriorDimension} from '../src/cutMeasurements.ts';

test('single-panel cuts use part sizes; combined blanks retain their dimensions',()=>{
 const part={id:'p',label:'Panel',material:'Wood',grain:'none' as const,thickness:12,length:300,width:200,quantity:1};
 const layout:Layout={instance:'s:1',stock:{...part,id:'s',length:1000,width:200},placements:[{part,instance:'p:1',x:0,y:0,w:300,h:200,rotated:false}],free:[],cuts:[{axis:'x',at:300,from:0,to:200,kerf:2}]};
 assert.equal(needsInteriorDimension(layout,sharedCutMeasurements(layout,0)[0]),false);
 layout.stock.width=400;layout.cuts[0].to=400;
 assert.equal(needsInteriorDimension(layout,sharedCutMeasurements(layout,0)[0]),false,'Longer saw travel does not require repeating the panel size');
 layout.cuts[0].at=602;
 assert.equal(needsInteriorDimension(layout,sharedCutMeasurements(layout,0)[0]),true,'Combined-panel width must remain labeled');
});


test('shop layout suppresses redundant 594, 532 and 508.6 dimensions but preserves combined sizes',async()=>{
 const {readFileSync}=await import('node:fs');
 const {optimize,optimizeSheets}=await import('../src/engine.ts');
 const p=JSON.parse(readFileSync(new URL('../examples/cabinet-whole-mm.cutcraft.json',import.meta.url),'utf8'));
 const result=optimizeSheets(p,optimize(p));
 const groups=result.layouts.flatMap(layout=>sharedCutMeasurements(layout,p.settings.trim).map(c=>({c,needed:needsInteriorDimension(layout,c)})));
 for(const size of [594,532,508.6]){
  const matches=groups.filter(({c})=>Math.abs(c.measurement.distance-size)<1e-5);
  assert.ok(matches.length>0);
  assert.ok(matches.every(g=>!g.needed),`${size} already appears inside the referenced panel`);
 }
 assert.ok(groups.some(({c,needed})=>needed&&Math.abs(c.measurement.distance-433.6)<1e-5),'Keep combined drawer-face blank dimension including kerf');
});

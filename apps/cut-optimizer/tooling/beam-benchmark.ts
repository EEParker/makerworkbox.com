import {layoutMetrics,planMetrics,practicalScore} from '../src/scoring.ts';
import {beamLayout} from '../src/beam.ts';
import {balancedScore} from '../src/scoring.ts';
// Experimental single-sheet beam search. Not used by the browser optimizer.
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { optimize, type Project, type MaterialRow, type Rect, type Cut, type Placement, type Layout } from '../src/engine.ts';

const EPS=1e-5;
type Item={part:MaterialRow;instance:string};
type State={free:Rect[];placed:Placement[];cuts:Cut[];remaining:Item[]};
function metrics(placed:Placement[],free:Rect[],kerf:number){
  let aligned=0,rip=0;
  const near=(a:number,b:number)=>Math.abs(a-b)<EPS;
  for(let i=0;i<placed.length;i++)for(let j=i+1;j<placed.length;j++){
    const a=placed[i],b=placed[j];
    const x=near(a.y,b.y)&&near(a.h,b.h)&&(near(a.x+a.w+kerf,b.x)||near(b.x+b.w+kerf,a.x));
    const y=near(a.x,b.x)&&near(a.w,b.w)&&(near(a.y+a.h+kerf,b.y)||near(b.y+b.h+kerf,a.y));
    if(x||y)aligned++;
    if((x&&Math.min(a.w/a.h,b.w/b.h)>=3)||(y&&Math.min(a.h/a.w,b.h/b.w)>=3))rip++;
  }
  const largest=[...free].sort((a,b)=>b.w*b.h-a.w*a.h)[0];
  return {aligned,rip,largest,largestArea:largest?largest.w*largest.h:0};
}
function options(part:MaterialRow,stock:MaterialRow){
  return [false,true].filter(rotated=>{
    if(part.grain==='none')return true;
    const grain=rotated?(part.grain==='length'?'width':'length'):part.grain;
    return grain===stock.grain;
  }).map(rotated=>({rotated,w:rotated?part.width:part.length,h:rotated?part.length:part.width}));
}
function fits(r:Rect,w:number,h:number,k:number){
  const x=r.w-w,y=r.h-h;
  return x>=-EPS&&y>=-EPS&&(x<EPS||x>=k-EPS)&&(y<EPS||y>=k-EPS);
}
function verify(p:Project,l:Layout){
  const near=(a:number,b:number)=>Math.abs(a-b)<1e-4,t=p.settings.trim;
  const leaves:Rect[]=[{x:t,y:t,w:l.stock.length-2*t,h:l.stock.width-2*t}];
  assert.equal(l.placements.length,p.parts.reduce((s,r)=>s+r.quantity,0));
  assert.equal(new Set(l.placements.map(r=>r.instance)).size,l.placements.length);
  for(const c of l.cuts){
    const i=leaves.findIndex(r=>c.axis==='x'?near(r.y,c.from)&&near(r.y+r.h,c.to)&&c.at>=r.x-EPS&&c.at+c.kerf<=r.x+r.w+EPS:near(r.x,c.from)&&near(r.x+r.w,c.to)&&c.at>=r.y-EPS&&c.at+c.kerf<=r.y+r.h+EPS);
    assert.ok(i>=0,'Executable cut');const r=leaves.splice(i,1)[0];
    if(c.axis==='x')leaves.push({...r,w:c.at-r.x},{...r,x:c.at+c.kerf,w:r.x+r.w-c.at-c.kerf});
    else leaves.push({...r,h:c.at-r.y},{...r,y:c.at+c.kerf,h:r.y+r.h-c.at-c.kerf});
  }
  for(const r of l.placements){
    assert.ok(leaves.some(f=>near(f.x,r.x)&&near(f.y,r.y)&&near(f.w,r.w)&&near(f.h,r.h)));
    assert.ok(options(r.part,l.stock).some(o=>o.rotated===r.rotated&&near(o.w,r.w)&&near(o.h,r.h)),'Grain and dimensions');
  }
  for(const r of l.free)assert.ok(leaves.some(f=>near(f.x,r.x)&&near(f.y,r.y)&&near(f.w,r.w)&&near(f.h,r.h)),'Physical offcut');
  assert.ok(near([...l.free,...l.placements].reduce((s,r)=>s+r.w*r.h,0)+l.cuts.reduce((s,c)=>s+c.kerf*(c.to-c.from),0),(l.stock.length-2*t)*(l.stock.width-2*t)));
}
const cabinet=JSON.parse(await readFile('examples/cabinet.cutcraft.json','utf8')) as Project;
const cases:Project[]=[19.05,12.7].map(thickness=>({...cabinet,name:`Cabinet ${thickness} mm`,settings:{...cabinet.settings,objective:'alignment'},parts:cabinet.parts.filter(p=>p.thickness===thickness),stock:cabinet.stock.filter(s=>s.thickness===thickness)}));
function fixture(name:string,dimensions:[number,number,number][],grain:'length'|'width'='length'):Project{
  return {version:1,name,mode:'sheet',units:'mm',settings:{kerf:1.6,trim:5,algorithm:'auto',objective:'alignment'},stock:[{id:'s',label:'Sheet',material:'Birch',thickness:12,length:1200,width:800,quantity:1,grain}],parts:dimensions.map(([length,width,quantity],i)=>({id:`p${i}`,label:`Part ${i}`,material:'Birch',thickness:12,length,width,quantity,grain:'length'}))};
}
cases.push(fixture('Narrow strips',[[450,80,4],[300,120,4],[180,160,2]]),fixture('Mixed repeats',[[420,270,2],[350,180,2],[220,110,4]]),fixture('Rotated grain',[[350,220,2],[260,160,2],[180,90,4]],'width'));
const rows:unknown[]=[];
for(const p of cases){
  const started=performance.now(),baseline=optimize(p,{beamSearch:false}),ms=performance.now()-started;
  assert.equal(baseline.unplaced.length,0);assert.equal(baseline.layouts.length,1);verify(p,baseline.layouts[0]);
  const summarize=(layout:Layout)=>{const m=metrics(layout.placements,layout.free,p.settings.kerf);const r={...baseline,layouts:[layout],cutCount:layout.cuts.length,alignedEdges:m.aligned,ripAlignedEdges:m.rip};r.metrics=planMetrics(r,p);return {cuts:r.cutCount,aligned:m.aligned,rip:m.rip,offcut:m.largest?`${m.largest.w.toFixed(2)} x ${m.largest.h.toFixed(2)}`:'none',...r.metrics,workshopScore:practicalScore(r,p)};};
  const current=summarize(baseline.layouts[0]);
  rows.push({case:p.name,method:'Heuristic baseline',ms:+ms.toFixed(1),...current});
  for(const width of [24,64]){
    const result=beamLayout(baseline.layouts[0],p.settings,performance.now()+750,width);if(result.layout)verify(p,result.layout);
    rows.push({case:p.name,method:`Beam ${width}`,ms:+(result.ms||0).toFixed(1),expanded:result.expanded,limited:result.limited,complete:!!result.layout,...(result.layout?summarize(result.layout):{})});
  }
  console.log(p.name,'finished');
}
await writeFile('examples/beam-benchmark.json',JSON.stringify({scope:'Production beam search candidates; max 75,000 expansions or 750 ms per sheet; balanced score includes cuts',rows},null,2));
console.table(rows);

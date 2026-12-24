import {beamLayout} from '../src/beam.ts';
import {gradedRows} from '../src/gradedRows.ts';
import {balancedScore,layoutMetrics,minimumOffcutWidth,offcutAssessment,cuttingEffort,practicalScore,planMetrics,tradeoffPlans} from '../src/scoring.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { optimize, optimizeSheets, validate, type Project, type Result, type Rect } from '../src/engine.ts';
import { example, linearExample } from '../src/example.ts';
import { exportCsv, importProject } from '../src/io.ts';

function check(p: Project, result: Result) {
  const linear = p.mode === 'linear', eps = 0.0001;
  const eq = (a: number,b: number) => Math.abs(a-b)<eps;
  assert.equal(result.layouts.reduce((s,l)=>s+l.placements.length,0)+result.unplaced.length,p.parts.reduce((s,r)=>s+r.quantity,0));
  const instances=result.layouts.flatMap(l=>l.placements.map(r=>r.instance));
  assert.equal(new Set(instances).size,instances.length,'Each requested instance is placed at most once');
  const consumed = new Map<string,number>();
  for(const l of result.layouts) {
    consumed.set(l.stock.id,(consumed.get(l.stock.id)||0)+1);
    assert.ok(consumed.get(l.stock.id)!<=l.stock.quantity);
    const trim=p.settings.trim;
    const leaves:Rect[]=[{x:trim,y:linear?0:trim,w:l.stock.length-2*trim,h:linear?1:l.stock.width-2*trim}];
    // Replay every guillotine cut on the remaining physical rectangles.
    for(const c of l.cuts) {
      const index=leaves.findIndex(r=>c.axis==='x'?eq(r.y,c.from)&&eq(r.y+r.h,c.to)&&c.at>=r.x-eps&&c.at+c.kerf<=r.x+r.w+eps:eq(r.x,c.from)&&eq(r.x+r.w,c.to)&&c.at>=r.y-eps&&c.at+c.kerf<=r.y+r.h+eps);
      assert.ok(index>=0,'Every cut spans a currently available rectangle');
      const r=leaves.splice(index,1)[0];
      if(c.axis==='x') leaves.push({...r,w:c.at-r.x},{...r,x:c.at+c.kerf,w:r.x+r.w-c.at-c.kerf});
      else leaves.push({...r,h:c.at-r.y},{...r,y:c.at+c.kerf,h:r.y+r.h-c.at-c.kerf});
    }
    for(const r of l.placements) {
      assert.ok(eq(r.w,r.rotated?r.part.width:r.part.length));
      assert.ok(eq(r.h,linear?1:r.rotated?r.part.length:r.part.width));
      assert.ok(leaves.some(f=>eq(f.x,r.x)&&eq(f.y,r.y)&&eq(f.w,r.w)&&eq(f.h,r.h)),'Each part is isolated by the recorded cuts');
      assert.equal(r.part.material,l.stock.material);
      assert.ok(eq(r.part.thickness,l.stock.thickness));
      if(!linear&&r.part.grain!=='none') assert.equal(r.rotated?(r.part.grain==='length'?'width':'length'):r.part.grain,l.stock.grain);
    }
    const rects=[...l.placements,...l.free];
    for(let i=0;i<rects.length;i++) {
      const r=rects[i];
      assert.ok(r.x>=trim-eps && r.y>=(linear?0:trim)-eps && r.x+r.w<=l.stock.length-trim+eps && r.y+r.h<=(linear?1:l.stock.width-trim)+eps);
      for(let j=i+1;j<rects.length;j++) {const b=rects[j];assert.ok(r.x+r.w<=b.x+eps || b.x+b.w<=r.x+eps || r.y+r.h<=b.y+eps || b.y+b.h<=r.y+eps,'No overlapping pieces or offcuts');}
    }
    const area=rects.reduce((s,r)=>s+r.w*r.h,0)+l.cuts.reduce((s,c)=>s+(c.to-c.from)*c.kerf,0);
    assert.ok(eq(area,(l.stock.length-2*trim)*(linear?1:l.stock.width-2*trim)),'Parts, offcuts and sawdust conserve usable stock');
  }
}

test('graded rows consolidate end waste above wider rows with replayable cuts',()=>{
  const p=structuredClone(example);p.settings.trim=5;p.settings.kerf=2;
  p.stock=[{...p.stock[1],length:1010,width:610,quantity:1}];
  p.parts=[200,400,300].map((length,i)=>({...p.parts[5],id:`graded-${i}`,length,width:100,quantity:2}));
  const base=optimize(p,{beamSearch:false});
  const input={...base.layouts[0],placements:p.parts.flatMap((part,i)=>[0,1].map(j=>({part,instance:`${part.id}:${j+1}`,rotated:false,x:5+j*(part.length+2),y:5+i*102,w:part.length,h:100})))};
  const layout=gradedRows(input,p.settings,3)!;assert.ok(layout);
  check(p,{...base,layouts:[layout],cutCount:layout.cuts.length});
  assert.deepEqual([...new Set(layout.placements.map(r=>r.y))].map(y=>layout.placements.filter(r=>r.y===y).reduce((n,r)=>n+r.w,0)),[800,600,400]);
  assert.ok(layout.free.some(r=>r.y===5+304+2&&r.w===1000&&r.h===294),'One full-width top offcut');
  assert.ok(layout.free.filter(r=>r.y===5).every(r=>r.w<200),'No large lower-row end offcut');
  assert.ok(layout.placements.every(r=>!r.rotated));
});
test('printer cabinet: 19 parts, two sheets, correct material separation',()=>{
  const r=optimize(example);check(example,r);assert.equal(r.unplaced.length,0);assert.equal(r.layouts.length,2);assert.equal(r.layouts.reduce((s,l)=>s+l.placements.length,0),19);assert.ok(r.utilization>53&&r.utilization<54);
});
test('linear bars preserve kerf, ends and quantity',()=>{const r=optimize(linearExample);check(linearExample,r);assert.equal(r.unplaced.length,0);assert.equal(r.layouts.length,2);});

test('per-sheet settings preserve assigned parts and untouched sheets',()=>{
 const p=structuredClone(example),base=optimize(p),sheet=base.layouts[1];
 p.sheetSettings={[sheet.instance]:{algorithm:'strip',stripDirection:'horizontal',objective:'offcut',minUsableOffcutWidth:null}};
 const result=optimizeSheets(p,base);check(p,result);
 assert.deepEqual(result.layouts[0],base.layouts[0]);
 assert.deepEqual(result.layouts[1].placements.map(r=>r.instance).sort(),sheet.placements.map(r=>r.instance).sort());
 assert.deepEqual(importProject(JSON.stringify(p),p).sheetSettings,p.sheetSettings);
 assert.throws(()=>validate({...p,sheetSettings:{bad:{algorithm:'invalid'}}}));
});

test('strip direction is enforced on every alternative, with full-sheet cuts first',()=>{
  for(const direction of ['horizontal','vertical'] as const)for(const grain of ['none','length','width'] as const){
    const p=structuredClone(example);p.settings.algorithm='strip';p.settings.stripDirection=direction;p.settings.trim=4;
    p.stock=p.stock.map(s=>({...s,quantity:4,grain}));p.parts=p.parts.map(r=>({...r,grain}));
    const result=optimize(p);assert.equal(result.unplaced.length,0);
    for(const candidate of result.alternatives??[result]){
      check(p,candidate);
      for(const sheet of candidate.layouts){
        let crosscutsStarted=false;
        for(const cut of sheet.cuts){
          const primary=cut.axis===(direction==='horizontal'?'y':'x')&&Math.abs(cut.from-4)<1e-5&&Math.abs(cut.to-(direction==='horizontal'?sheet.stock.length:sheet.stock.width)+4)<1e-5;
          if(primary){
            assert.equal(crosscutsStarted,false,'All sheet-length cuts precede crosscuts');
            assert.equal(cut.from,4);
            assert.ok(Math.abs(cut.to-(direction==='horizontal'?sheet.stock.length:sheet.stock.width)+4)<1e-5);
          }else crosscutsStarted=true;
        }
      }
    }
    assert.equal(importProject(JSON.stringify(p),p).settings.stripDirection,direction);
  }
});
test('aligned cabinet layouts have executable shared cuts and no lost parts',()=>{
  for(const objective of ['cuts','alignment'] as const){const p=structuredClone(example);p.settings.objective=objective;const r=optimize(p);check(p,r);assert.equal(r.unplaced.length,0);assert.equal(r.layouts.length,2);assert.ok(r.cutCount<=26);assert.ok(r.alignedEdges!>=8);}
});
test('alternatives retain aligned stretchers and a full-length offcut',()=>{
  const r=optimize(example);check(example,r);
  const sheet=(r.alternatives||[r]).flatMap(a=>a.layouts).find(l=>l.stock.thickness===12.7&&l.free.some(f=>f.w>2438&&f.h>479))!;
  assert.ok(sheet,'Retain the full-length offcut alternative');
  const stretchers=sheet.placements.filter(p=>p.part.id==='stretcher').sort((a,b)=>a.x-b.x);
  assert.equal(stretchers.length,2);
  assert.equal(stretchers[0].y,stretchers[1].y);
  assert.ok(Math.abs(stretchers[1].x-stretchers[0].x-stretchers[0].w-example.settings.kerf)<0.0001);
  assert.ok(stretchers.every(p=>!p.rotated));
  const largest=[...sheet.free].sort((a,b)=>b.w*b.h-a.w*a.h)[0];
  assert.equal(largest.w,2438.4);assert.ok(largest.h>=479.85-0.0001);
  assert.equal(sheet.cuts[0].axis,'y');assert.equal(sheet.cuts[0].from,0);assert.equal(sheet.cuts[0].to,2438.4);
});
test('CAD floating-point dimensions and one-row-per-board preserve the practical layout',()=>{
  const p=structuredClone(example);
  p.parts=p.parts.flatMap(r=>Array.from({length:r.quantity},(_,i)=>({...r,id:`${r.id}-${i}`,quantity:1,length:r.length+1e-13,width:r.width+1e-13})));
  const r=optimize(p);check(p,r);
  const drawer=(r.alternatives||[r]).flatMap(a=>a.layouts).find(l=>l.stock.thickness===12.7&&l.free.some(f=>f.w>2438&&f.h>479))!;
  const pads=drawer.placements.filter(r=>r.part.id.startsWith('stretcher-'));
  const bottoms=drawer.placements.filter(r=>r.part.id.startsWith('bottom-'));
  assert.equal(pads.length,2);assert.equal(pads[0].y,pads[1].y);
  assert.ok(bottoms.every(r=>Math.abs(r.y)<0.0001));
  assert.ok(pads.every(r=>r.y>531));
  assert.ok(drawer.free.some(r=>r.w>=2438.4-0.0001&&r.h>=479.85-0.0001));
});
test('mixed candidates respect trim, changed kerf, rotated grain and repeated dimensions',()=>{
  for(let i=0;i<12;i++){
    const p=structuredClone(example);p.settings.trim=3+i;p.settings.kerf=1+i/8;
    p.stock=[{...p.stock[1],quantity:2,grain:i%2?'width':'length'}];
    p.parts=Array.from({length:3},(_,j)=>({...p.parts[5],id:`repeated-${j}`,length:420+j*35,width:80+j*30,quantity:2+j}));
    check(p,optimize(p));
  }
});
test('exact fits require no cut; a too-small remainder cannot fit the blade',()=>{
  const p=structuredClone(linearExample);p.settings.trim=0;p.stock=[{...p.stock[0],length:700,quantity:1}];p.parts=[{...p.parts[0],length:700,quantity:1}];assert.equal(optimize(p).cutCount,0);
  p.parts[0].length=699;assert.equal(optimize(p).unplaced.length,1);
  p.parts[0].length=698;const r=optimize(p);assert.equal(r.unplaced.length,0);check(p,r);
});
test('grain and stock exhaustion prevent impossible layouts',()=>{
  const p=structuredClone(example);p.stock=[{...p.stock[0],length:100,width:200,quantity:1}];p.parts=[{...p.parts[0],length:150,width:80,quantity:1,grain:'length'}];assert.equal(optimize(p).unplaced.length,1);
  p.parts[0].grain='none';assert.equal(optimize(p).unplaced.length,0);
  p.parts[0].quantity=3;assert.ok(optimize(p).unplaced.length>=2);
});
test('linear stock must match cross section',()=>{const p=structuredClone(linearExample);p.stock[0].width=40;assert.equal(optimize(p).unplaced.length,10);});
test('invalid numbers, duplicate IDs and excessive quantities are rejected',()=>{
  for(const n of [NaN,Infinity,-1,0]) {const p=structuredClone(example);p.parts[0].length=n;assert.throws(()=>validate(p));}
  const p=structuredClone(example);p.parts.push(p.parts[0]);assert.throws(()=>validate(p));p.parts.pop();p.parts[0].quantity=501;assert.throws(()=>validate(p));
});
test('JSON and quoted CSV preserve dimensions and labels',()=>{
  const p=structuredClone(example);p.parts[0].label='Top, "birch"\nfinished';
  assert.deepEqual(importProject(JSON.stringify(p),p),p);
  const csv=importProject(exportCsv(p),p);assert.deepEqual(csv.parts.map(({id,...r})=>r),p.parts.map(({id,...r})=>r));
  assert.throws(()=>importProject('kind,label\npart,side',p));
});
test('deterministic randomized geometries preserve physical cutting invariants',()=>{
  let seed=917;const rnd=()=>((seed=(seed*1664525+1013904223)>>>0)/2**32);
  for(let i=0;i<60;i++) {
    const p=structuredClone(example);p.settings.trim=rnd()*10;p.settings.kerf=rnd()*5;p.settings.algorithm=(['auto','guillotine','strip'] as const)[i%3];
    p.stock=[{...p.stock[0],quantity:3,length:800,width:400}];p.parts=Array.from({length:15},(_,j)=>({...p.parts[0],id:`p${j}`,length:20+rnd()*500,width:20+rnd()*280,quantity:1,grain:j%2?'none':'length'}));
    check(p,optimize(p));assert.deepEqual(optimize(p),optimize(p));
  }
});


test('beam candidates improve the balanced score and preserve the better drawer plan',()=>{
  const p=structuredClone(example);p.settings.objective='alignment';
  const before=optimize(p,{beamSearch:false}),after=optimize(p);
  check(p,after);
  assert.ok(practicalScore(after,p)>=practicalScore(before,p)-1e-5);
  assert.match(after.algorithm,/Beam search/);
  const main=after.layouts.find(l=>l.stock.thickness===19.05)!;
  assert.ok(!main.free.some(f=>f.w>2400&&f.h<50),'Do not strip the entire sheet to save one cut');
  assert.ok(main.free.some(f=>f.w>840&&f.h>1219),'Keep the broad offcut full width');
  const oldMain=before.layouts.find(l=>l.stock.thickness===19.05)!;
  assert.ok(layoutMetrics(main.placements,main.free,p.settings.kerf).largestArea>layoutMetrics(oldMain.placements,oldMain.free,p.settings.kerf).largestArea);
  const drawer=after.layouts.find(l=>l.stock.thickness===12.7)!;
  assert.ok((after.alternatives||[after]).some(a=>a.layouts.some(l=>l.stock.thickness===12.7&&l.free.some(f=>f.w>2438&&f.h>479))));
  assert.deepEqual(after.layouts.map(l=>l.instance),before.layouts.map(l=>l.instance));
});

test('expired or oversized beam searches leave the incumbent available',()=>{
  const p=structuredClone(example),base=optimize(p,{beamSearch:false});
  assert.equal(beamLayout(base.layouts[0],p.settings,performance.now()-1).layout,undefined);
  const l=base.layouts[0];
  assert.equal(beamLayout({...l,placements:Array.from({length:25},()=>l.placements[0])},p.settings,performance.now()+1000).layout,undefined);
});


test('balanced offcuts penalize a long sliver despite equal unused area',()=>{
 const compact=layoutMetrics([],[{x:0,y:0,w:1000,h:500}],1.6);
 const fragmented=layoutMetrics([],[{x:0,y:0,w:1000,h:480},{x:0,y:0,w:2000,h:10}],1.6);
 assert.ok(compact.offcutValue>fragmented.offcutValue);
 const rotated=layoutMetrics([],[{x:0,y:0,w:500,h:1000}],1.6);
 assert.equal(compact.offcutValue,rotated.offcutValue);
});


test('offcut reference follows parts, supports custom width and can be disabled',()=>{
 const p=structuredClone(example);
 const main=p.parts.filter(r=>r.thickness===19.05),drawer=p.parts.filter(r=>r.thickness===12.7);
 assert.equal(minimumOffcutWidth(p.settings,main),152.4);
 assert.equal(minimumOffcutWidth(p.settings,drawer),100);
 p.settings.minUsableOffcutWidth=76.2;
 assert.equal(minimumOffcutWidth(p.settings,main),76.2);
 assert.equal(importProject(JSON.stringify(p),example).settings.minUsableOffcutWidth,76.2);
 const free=[{x:0,y:0,w:2000,h:20}];
 assert.ok(layoutMetrics([],free,1.6,76.2).narrowWaste>0);
 assert.equal(layoutMetrics([],free,1.6,0).narrowWaste,0);
 p.settings.minUsableOffcutWidth=0;check(p,optimize(p));
 for(const invalid of [-1,NaN,Infinity]){p.settings.minUsableOffcutWidth=invalid;assert.throws(()=>validate(p));}
});


test('automatic offcut fit checks both dimensions, grain, material and kerf',()=>{
 const p=structuredClone(example),stock=p.stock[1],part={...p.parts[5],length:550,width:100,quantity:1};
 const r=(w:number,h:number)=>({x:0,y:0,w,h});
 assert.equal(offcutAssessment(r(200,100),stock,[part],p.settings).usable,false);
 assert.equal(offcutAssessment(r(550,100),stock,[part],p.settings).usable,true);
 assert.equal(offcutAssessment(r(550.5,100),stock,[part],p.settings).usable,false);
 assert.equal(offcutAssessment(r(100,550),stock,[part],p.settings).usable,false);
 assert.equal(offcutAssessment(r(100,550),stock,[{...part,grain:'none'}],p.settings).usable,true);
 assert.equal(offcutAssessment(r(600,200),stock,[{...part,material:'Other'}],p.settings).usable,false);
 assert.equal(offcutAssessment(r(600,200),stock,[{...part,thickness:19}],p.settings).usable,false);
 assert.equal(offcutAssessment(r(100,100),stock,[part],{...p.settings,minUsableOffcutWidth:80}).usable,true);
 assert.equal(offcutAssessment(r(1,1),stock,[part],{...p.settings,minUsableOffcutWidth:0}).fitness,1);
});

test('cut effort measures local distances, not global coordinates',()=>{
 const p=structuredClone(example);p.settings.trim=0;p.settings.kerf=2;
 const layout={stock:{...p.stock[0],length:306,width:100},instance:'s:1',placements:[],free:[],cuts:[{axis:'x' as const,at:100,from:0,to:100,kerf:2},{axis:'x' as const,at:202,from:0,to:100,kerf:2}]};
 assert.deepEqual(cuttingEffort(layout,p),{setupChanges:0,directionChanges:0,distinctSettings:1,cutLength:200});
});

test('grouped beam places paired parts with replayable internal cuts',()=>{
 const p=structuredClone(example);p.parts=[{...p.parts[5],quantity:4,length:400,width:100}];p.stock=[{...p.stock[1],length:1000,width:700}];p.settings.trim=5;
 const base=optimize(p,{beamSearch:false});
 const b=beamLayout(base.layouts[0],p.settings,performance.now()+2000,24,p.parts);
 assert.ok(b.layout);assert.ok((b.groupedExpanded||0)>0);
 check(p,{...base,layouts:[b.layout],cutCount:b.layout.cuts.length});
});

test('all retained alternatives obey stock, grain, kerf and cut sequence constraints',()=>{
 const p=structuredClone(example),r=optimize(p);assert.ok(r.alternatives!.length>1);assert.ok(r.alternatives!.length<=4);
 for(const a of r.alternatives!){check(p,a);assert.equal(a.stockMeasure,r.stockMeasure);assert.equal(a.unplaced.length,r.unplaced.length);assert.deepEqual(a.metrics,planMetrics(a,p));assert.equal(a.alternatives,undefined);}
 const bad={...r,cutCount:r.cutCount+1,metrics:{...r.metrics!,setupChanges:r.metrics!.setupChanges+1}};
 assert.ok(!tradeoffPlans([r,bad],r).some(a=>a.cutCount===bad.cutCount));
});


test('508 mm square drawer interior retains valid cabinet alternatives',()=>{
 const p=structuredClone(example);
 for(const part of p.parts){if(part.id==='bottom')part.width=533.4;if(part.id==='upper-side'||part.id==='lower-side')part.length=533.4;}
 const r=optimize(p);check(p,r);
 for(const a of r.alternatives||[])check(p,a);
 assert.ok((r.alternatives||[r]).some(a=>a.cutCount<=25));
});

test('whole-mm shop project preserves every part, grain and executable kerf-aware cut',async()=>{
 const {readFileSync}=await import('node:fs');
 const p=JSON.parse(readFileSync(new URL('../examples/cabinet-whole-mm.cutcraft.json',import.meta.url),'utf8')) as Project;
 const result=optimizeSheets(p,optimize(p));
 check(p,result);
 assert.equal(result.unplaced.length,0);
 assert.equal(result.layouts.length,2);
});

test('removable-bottom cabinet preserves cut faces and produces valid grooved-board blanks',async()=>{
 const {readFileSync}=await import('node:fs');
 const p=JSON.parse(readFileSync(new URL('../examples/cabinet-removable-bottoms.cutcraft.json',import.meta.url),'utf8')) as Project;
 const dims=(id:string)=>{const r=p.parts.find(r=>r.id===id)!;return [r.length,r.width,r.thickness];};
 assert.deepEqual(dims('UpperFace'),[552,152,18]);assert.deepEqual(dims('LowerFace'),[552,280,18]);
 assert.deepEqual(dims('UpperBottom'),[524,516.6,12]);assert.deepEqual(dims('LowerBottom'),[524,516.6,12]);
 assert.deepEqual(dims('UpperLeft'),[532,139,12]);assert.deepEqual(dims('UpperBack'),[508.6,121,12]);
 assert.deepEqual(dims('LowerLeft'),[532,254,12]);assert.deepEqual(dims('LowerBack'),[508.6,236,12]);
 assert.equal(p.parts.find(r=>r.id==='UpperBottom')!.grain,'width');
 const result=optimize(p);check(p,result);assert.equal(result.unplaced.length,0);assert.equal(result.layouts.length,2);
});

 test('strip mode crosscuts unequal-depth parts from a common strip before size trimming',()=>{
 for(const direction of ['horizontal','vertical'] as const){
  const vertical=direction==='vertical';
  const p:Project={version:1,name:'Strip trims',mode:'sheet',units:'mm',settings:{kerf:2,trim:0,algorithm:'strip',stripDirection:direction,objective:'offcut'},stock:[{id:'s',label:'Sheet',material:'Ply',thickness:12,length:vertical?600:1200,width:vertical?1200:600,quantity:1,grain:'length'}],parts:[500,480,460].map((depth,i)=>({id:`p${i}`,label:`Panel ${i}`,material:'Ply',thickness:12,length:vertical?depth:350,width:vertical?350:depth,quantity:1,grain:'length'}))};
  const result=optimize(p);assert.equal(result.unplaced.length,0);check(p,result);
  const layout=result.layouts[0],primary=vertical?'x':'y';
  assert.equal(layout.cuts[0].axis,primary);assert.equal(layout.cuts[0].from,0);assert.equal(layout.cuts[0].to,1200);
  assert.ok(layout.cuts.some(c=>c.axis===primary&&c.to-c.from===350),'Individual blanks are trimmed after crosscutting');
 }
});

test('fewer cuts takes precedence over stock usage when requested',()=>{
  const row={material:'test',thickness:12,quantity:1,grain:'none' as const};
  const p:Project={version:1,name:'Cut priority',mode:'sheet',units:'mm',settings:{algorithm:'guillotine',objective:'material',trim:0,kerf:2},parts:[[20,50],[40,40],[50,70],[70,50],[70,20]].map(([length,width],i)=>({...row,id:`p${i}`,label:`Panel ${i}`,length,width})),stock:[{...row,id:'s',label:'Sheet',length:150,width:100,quantity:3}]};
  const material=optimize(p,{beamSearch:false});check(p,material);
  p.settings.objective='cuts';
  const cuts=optimize(p,{beamSearch:false});check(p,cuts);
  assert.equal(material.unplaced.length,0);assert.equal(cuts.unplaced.length,0);
  assert.ok(cuts.cutCount<material.cutCount);
  assert.ok(cuts.stockMeasure>material.stockMeasure);
  const mixed=structuredClone(p);
  mixed.parts.push(...p.parts.map(r=>({...r,id:`other-${r.id}`,material:'other'})));
  mixed.stock.push({...p.stock[0],id:'other-stock',material:'other'});
  const combined=optimize(mixed,{beamSearch:false});check(mixed,combined);
  assert.equal(combined.cutCount,cuts.cutCount*2);
});

test('mixed guillotine compares directions and preserves executable cuts and grain',()=>{
  const p=structuredClone(example);
  p.settings.algorithm='strip';p.settings.stripDirection='mixed';
  const result=optimize(p,{beamSearch:false});check(p,result);
  assert.equal(result.unplaced.length,0);
  for(const alternative of result.alternatives??[])check(p,alternative);
  assert.ok(result.layouts.some(l=>new Set(l.cuts.map(c=>c.axis)).size===2));
  const auto=optimize({...p,settings:{...p.settings,algorithm:'auto'}},{beamSearch:false});
  assert.equal(result.cutCount,auto.cutCount);
  assert.equal(result.stockMeasure,auto.stockMeasure);
  p.sheetSettings={[result.layouts[0].instance]:{algorithm:'strip',stripDirection:'mixed'}};
  const perSheet=optimizeSheets(p,result,{beamSearch:false});check(p,perSheet);
  assert.equal(perSheet.unplaced.length,0);
  assert.equal(validate(JSON.parse(JSON.stringify(p))).settings.stripDirection,'mixed');
});

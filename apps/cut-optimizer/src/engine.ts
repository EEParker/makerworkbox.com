import { beamLayout } from './beam.ts';
import { gradedRows } from './gradedRows.ts';
import { layoutMetrics, planMetrics, practicalScore, tradeoffPlans } from './scoring.ts';

export type Grain = 'none' | 'length' | 'width';
export type MaterialRow = { id: string; label: string; material: string; thickness: number; length: number; width: number; quantity: number; grain: Grain };
export type Project = {
  version: 1; name: string; mode: 'sheet' | 'linear'; units: 'mm' | 'in';
  inchFormat?: 'decimal'|'fraction';
  fractionPrecision?: 2|4|8|16|32|64;
  settings: { kerf: number; trim: number; minUsableOffcutWidth?: number; algorithm: 'auto' | 'guillotine' | 'strip'; stripDirection?: 'horizontal' | 'vertical' | 'mixed'; objective: 'material' | 'cuts' | 'offcut' | 'alignment'; bladeProfileId?: string };
  parts: MaterialRow[]; stock: MaterialRow[];
  materialColors?: Record<string, string>;
  sheetSettings?: Record<string, {algorithm?: 'auto'|'guillotine'|'strip'; objective?: 'material'|'cuts'|'offcut'|'alignment'; stripDirection?: 'horizontal'|'vertical'|'mixed'; minUsableOffcutWidth?: number|null}>;
};
export type Rect = { x: number; y: number; w: number; h: number };
export type Placement = Rect & { part: MaterialRow; instance: string; rotated: boolean };
export type Cut = { axis: 'x' | 'y'; at: number; from: number; to: number; kerf: number };
export type Layout = { stock: MaterialRow; instance: string; placements: Placement[]; free: Rect[]; cuts: Cut[] };
export type Result = { layouts: Layout[]; unplaced: MaterialRow[]; utilization: number; stockMeasure: number; usedMeasure: number; algorithm: string; cutCount: number; alignedEdges?:number; ripAlignedEdges?:number; metrics?:import('./scoring.ts').PlanMetrics; alternatives?:Result[] };
const EPS = 0.00001;

export function validate(input: unknown): Project {
  const p = input as Project;
  if (!p || p.version !== 1 || typeof p.name !== 'string' || p.name.length > 200) throw Error('Expected a version 1 kerfpath project with a name.');
  if(p.fractionPrecision!==undefined&&![2,4,8,16,32,64].includes(p.fractionPrecision))throw Error('Invalid fraction precision.');
  if (!['sheet', 'linear'].includes(p.mode) || !['mm', 'in'].includes(p.units)) throw Error('Invalid mode or display units. Dimensions in the file must be millimeters.');
  if (p.materialColors !== undefined && (!p.materialColors || Array.isArray(p.materialColors) || typeof p.materialColors !== 'object' || Object.entries(p.materialColors).some(([key,value]) => key.length > 200 || typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)))) throw Error('Material colors must be six-digit hex colors, such as #38705e.');
  if (!p.settings || !['auto', 'guillotine', 'strip'].includes(p.settings.algorithm) || !['material', 'cuts', 'offcut', 'alignment'].includes(p.settings.objective)) throw Error('Invalid optimization settings.');
  if(p.settings.stripDirection!==undefined&&!['horizontal','vertical','mixed'].includes(p.settings.stripDirection))throw Error('Invalid strip direction.');
  if(p.sheetSettings!==undefined){
    if(!p.sheetSettings||typeof p.sheetSettings!=='object'||Array.isArray(p.sheetSettings))throw Error('Invalid sheet preferences.');
    for(const override of Object.values(p.sheetSettings)){
      if(!override||typeof override!=='object'||Array.isArray(override))throw Error('Invalid sheet preferences.');
      const settings={...p.settings,...override,minUsableOffcutWidth:override.minUsableOffcutWidth===null?undefined:override.minUsableOffcutWidth??p.settings.minUsableOffcutWidth};
      validate({...p,settings,sheetSettings:undefined});
    }
  }
  for (const key of ['kerf', 'trim'] as const) if (!Number.isFinite(p.settings[key]) || p.settings[key] < 0 || p.settings[key] > 1000) throw Error(`${key} must be between 0 and 1000 mm.`);
  if (p.settings.minUsableOffcutWidth !== undefined && (!Number.isFinite(p.settings.minUsableOffcutWidth) || p.settings.minUsableOffcutWidth < 0 || p.settings.minUsableOffcutWidth > 1000000)) throw Error('Minimum usable offcut width must be between 0 and 1,000,000 mm.');
  for (const group of ['parts', 'stock'] as const) {
    if (!Array.isArray(p[group]) || !p[group].length || p[group].length > 500) throw Error(`Provide 1–500 ${group} rows.`);
    const ids = new Set<string>(); let total = 0;
    for (const r of p[group]) {
      if (!r || typeof r.id !== 'string' || !r.id || ids.has(r.id)) throw Error(`${group} IDs must be unique, nonempty strings.`);
      ids.add(r.id);
      if (typeof r.label !== 'string' || r.label.length > 200 || typeof r.material !== 'string' || !r.material.trim() || r.material.length > 200) throw Error(`${group}: provide a label and material (up to 200 characters).`);
      for (const key of ['length', 'width', 'thickness'] as const) if (!Number.isFinite(r[key]) || r[key] <= 0 || r[key] > 1000000) throw Error(`${r.label || group}: ${key} must be positive and at most 1,000,000 mm.`);
      if (!Number.isInteger(r.quantity) || r.quantity < 1 || r.quantity > 500) throw Error(`${r.label}: quantity must be an integer from 1 to 500.`);
      if (!['none', 'length', 'width'].includes(r.grain)) throw Error(`${r.label}: invalid grain direction.`);
      total += r.quantity;
    }
    if (total > 500) throw Error(`Limit each project to 500 ${group} pieces.`);
  }
  return structuredClone(p);
}

function compatible(a: MaterialRow, b: MaterialRow, linear: boolean) {
  return a.material.trim().toLowerCase() === b.material.trim().toLowerCase() && Math.abs(a.thickness - b.thickness) < EPS && (!linear || Math.abs(a.width - b.width) < EPS);
}
function orientations(part: MaterialRow, stock: MaterialRow, linear: boolean) {
  if (linear) return [{ w: part.length, h: 1, rotated: false }];
  return [false, true].filter(rotated => {
    if (part.grain === 'none') return true;
    if (stock.grain === 'none') return false;
    const dir = rotated ? (part.grain === 'length' ? 'width' : 'length') : part.grain;
    return dir === stock.grain;
  }).map(rotated => ({ w: rotated ? part.width : part.length, h: rotated ? part.length : part.width, rotated }));
}

function run(p: Project, strategy: 'guillotine' | 'strip', order: number, split: boolean): Result {
  const linear = p.mode === 'linear', { kerf, trim } = p.settings;
  const strictStrip=!linear&&p.settings.algorithm==='strip';
  const verticalStrip=strictStrip&&p.settings.stripDirection==='vertical';
  const parts = p.parts.flatMap(part => Array.from({ length: part.quantity }, (_, i) => ({ part, instance: `${part.id}:${i + 1}` })));
  const size = (r: MaterialRow) => linear ? r.length : order === 4 ? Math.max(0,...p.stock.filter(s=>compatible(r,s,false)).flatMap(s=>orientations(r,s,false)).map(o=>verticalStrip?o.w:o.h)) : order === 0 ? r.length * r.width : order === 1 ? Math.max(r.length, r.width) : order === 2 ? r.width : r.length;
  parts.sort((a, b) => size(b.part) - size(a.part) || a.instance.localeCompare(b.instance));
  const available = p.stock.flatMap(stock => Array.from({ length: stock.quantity }, (_, i) => ({ stock, instance: `${stock.id}:${i + 1}` })));
  available.sort((a, b) => a.stock.length * (linear ? 1 : a.stock.width) - b.stock.length * (linear ? 1 : b.stock.width));
  const layouts: Layout[] = [], unplaced: MaterialRow[] = [];
  const trimOffcuts = new Set<Rect>();
  for (const { part, instance } of parts) {
    type Choice = { layout: Layout; index: number; orientation: ReturnType<typeof orientations>[number]; score: number };
    let best: Choice | undefined;
    const consider = (layout: Layout) => {
      if (!compatible(part, layout.stock, linear)) return;
      layout.free.forEach((rect, index) => {
        for (const orientation of orientations(part, layout.stock, linear)) {
          if(strictStrip && trimOffcuts.has(rect))continue;
          if (orientation.w > rect.w + EPS || orientation.h > rect.h + EPS) continue;
          // A piece must leave room for the full blade unless it uses the existing edge.
          const dx = rect.w - orientation.w, dy = rect.h - orientation.h;
          if ((dx > EPS && dx < kerf - EPS) || (dy > EPS && dy < kerf - EPS)) continue;
          const score = strategy === 'strip' ? verticalStrip?dx*1e7+dy:dy * 1e7 + dx : rect.w * rect.h - orientation.w * orientation.h;
          if (!best || score < best.score) best = { layout, index, orientation, score };
        }
      });
    };
    layouts.forEach(consider);
    if (!best) {
      for (let i = 0; i < available.length; i++) {
        const { stock, instance: stockInstance } = available[i];
        if (stock.length <= 2 * trim || (!linear && stock.width <= 2 * trim)) continue;
        const candidate: Layout = { stock, instance: stockInstance, placements: [], cuts: [], free: [{ x: trim, y: linear ? 0 : trim, w: stock.length - 2 * trim, h: linear ? 1 : stock.width - 2 * trim }] };
        consider(candidate);
        if (best) { layouts.push(candidate); available.splice(i, 1); break; }
      }
    }
    // TypeScript doesn't track assignments made inside the candidate callback.
    const chosen = best as Choice | undefined;
    if (!chosen) { unplaced.push(part); continue; }
    const { layout, index, orientation: { w, h, rotated } } = chosen;
    const r = layout.free.splice(index, 1)[0];
    layout.placements.push({ x: r.x, y: r.y, w, h, part, instance, rotated });
    const dx = r.w - w, dy = r.h - h;
    const fullSpan=verticalStrip?Math.abs(r.h-(layout.stock.width-2*trim))<EPS:Math.abs(r.w-(layout.stock.length-2*trim))<EPS;
    const verticalFirst = linear || (strictStrip ? (fullSpan?verticalStrip:!verticalStrip) : strategy === 'strip' ? false : split);
    const addFree = (x: number, y: number, fw: number, fh: number, trimOnly=false) => { if (fw > EPS && fh > EPS) {const rect={ x, y, w: fw, h: fh };layout.free.push(rect);if(trimOnly)trimOffcuts.add(rect);} };
    const cutX = (height: number) => { if (dx > EPS) layout.cuts.push({ axis: 'x', at: r.x + w, from: r.y, to: r.y + height, kerf }); };
    const cutY = (width: number) => { if (dy > EPS) layout.cuts.push({ axis: 'y', at: r.y + h, from: r.x, to: r.x + width, kerf }); };
    if (verticalFirst) {
      cutX(r.h); cutY(w);
      addFree(r.x + w + kerf, r.y, dx - kerf, r.h);
      addFree(r.x, r.y + h + kerf, w, dy - kerf, strictStrip&&!fullSpan);
    } else {
      cutY(r.w); cutX(h);
      addFree(r.x, r.y + h + kerf, r.w, dy - kerf);
      addFree(r.x + w + kerf, r.y, dx - kerf, h, strictStrip&&!fullSpan);
    }
  }
  const stockMeasure = layouts.reduce((s, l) => s + l.stock.length * (linear ? 1 : l.stock.width), 0);
  if(strictStrip)for(const l of layouts){
    // Separate all full-sheet strips before crosscutting their individual parts.
    const primary=verticalStrip?'x':'y';
    const fullCut=(c:Cut)=>c.axis===primary&&Math.abs(c.from-trim)<EPS&&Math.abs(c.to-(verticalStrip?l.stock.width:l.stock.length)+trim)<EPS;
    l.cuts.sort((a,b)=>Number(fullCut(b))-Number(fullCut(a)));
  }
  const usedMeasure = layouts.reduce((s, l) => s + l.placements.reduce((v, r) => v + r.w * r.h, 0), 0);
  return { layouts, unplaced, stockMeasure, usedMeasure, utilization: stockMeasure ? usedMeasure / stockMeasure * 100 : 0, algorithm: linear ? 'Linear best fit' : strictStrip ? `Guillotine · ${verticalStrip?'vertical':'horizontal'} edge-to-edge cuts` : strategy === 'strip' ? 'Strip cutting' : 'Guillotine', cutCount: layouts.reduce((s, l) => s + l.cuts.length, 0) };
}

function groupedRun(p: Project, groupAxis: 'x' | 'y' | 'mixed', order: number, split: boolean, mask = 0): Result | null {
  if(p.mode !== 'sheet') return null;
  const buckets = new Map<string, {part:MaterialRow; instance:string; rotated:boolean; w:number; h:number}[]>();
  for(const part of p.parts) {
    const stocks=p.stock.filter(s=>compatible(part,s,false));
    if(!stocks.length || new Set(stocks.map(s=>s.grain)).size!==1) return null;
    const orientation=orientations(part,stocks[0],false)[0];
    if(!orientation) return null;
    const key=JSON.stringify([part.material.trim().toLowerCase(),part.thickness,stocks[0].grain,groupAxis==='x'?orientation.h:orientation.w]);
    const bucket=buckets.get(key)||[];
    for(let i=0;i<part.quantity;i++) bucket.push({part,instance:`${part.id}:${i+1}`,...orientation});
    buckets.set(key,bucket);
  }
  type Member = {part:MaterialRow; instance:string; rotated:boolean; w:number; h:number; offset:number};
  const groups=new Map<string,Member[]>(), macro:MaterialRow[]=[];
  const groupAxes=new Map<string,'x'|'y'>();
  const batches: {axis:'x'|'y';items:NonNullable<ReturnType<typeof buckets.get>>}[]=[];
  let bucketIndex=0;
  for(const items of buckets.values()) {
    const axis=groupAxis==='mixed'?((mask & (1<<bucketIndex++))?'x':'y'):groupAxis;
    if(groupAxis==='mixed'&&axis==='x') {
      const byHeight=new Map<number,typeof items>();
      for(const item of items){const row=byHeight.get(item.h)||[];row.push(item);byHeight.set(item.h,row);}
      for(const row of byHeight.values()) batches.push({axis,items:row});
    } else batches.push({axis,items});
  }
  for(const {axis,items:bucket} of batches) {
    bucket.sort((a,b)=>(axis==='x'?b.w-a.w:b.h-a.h)||a.instance.localeCompare(b.instance));
    const matching=p.stock.filter(s=>compatible(bucket[0].part,s,false));
    const maxExtent=Math.max(...matching.map(s=>(axis==='x'?s.length:s.width)-2*p.settings.trim));
    let members:Member[]=[],extent=0;
    const flush=()=>{
      if(!members.length) return;
      const id=`group-${macro.length}`;
      macro.push({...members[0].part,id,label:id,quantity:1,length:axis==='x'?extent:members[0].w,width:axis==='y'?extent:members[0].h,grain:matching[0].grain});
      groups.set(id,members);members=[];extent=0;
      groupAxes.set(id,axis);
    };
    for(const item of bucket) {
      const size=axis==='x'?item.w:item.h;
      if(members.length&&extent+p.settings.kerf+size>maxExtent+EPS) flush();
      const offset=members.length?extent+p.settings.kerf:0;
      members.push({...item,offset});extent=offset+size;
    }
    flush();
  }
  const result=run({...p,parts:macro},'guillotine',order,split);
  result.unplaced=result.unplaced.flatMap(m=>groups.get(m.id)!.map(r=>r.part));
  for(const layout of result.layouts) {
    const placed:Placement[]=[];
    for(const block of layout.placements) {
      const members=groups.get(block.part.id)!;
      const axis=groupAxes.get(block.part.id)!;
      for(let i=0;i<members.length;i++) {
        const m=members[i], alongX=(axis==='x')!==block.rotated;
        const w=block.rotated?m.h:m.w,h=block.rotated?m.w:m.h;
        const x=block.x+(alongX?m.offset:0),y=block.y+(alongX?0:m.offset);
        placed.push({x,y,w,h,part:m.part,instance:m.instance,rotated:m.rotated!==block.rotated});
        if(i<members.length-1) layout.cuts.push(alongX?{axis:'x',at:x+w,from:block.y,to:block.y+block.h,kerf:p.settings.kerf}:{axis:'y',at:y+h,from:block.x,to:block.x+block.w,kerf:p.settings.kerf});
      }
    }
    layout.placements=placed;
  }
  result.usedMeasure=result.layouts.reduce((s,l)=>s+l.placements.reduce((v,r)=>v+r.w*r.h,0),0);
  result.utilization=result.stockMeasure?result.usedMeasure/result.stockMeasure*100:0;
  result.cutCount=result.layouts.reduce((s,l)=>s+l.cuts.length,0);
  result.algorithm=groupAxis==='mixed'?'Mixed aligned groups':groupAxis==='y'?'Aligned columns':'Aligned rows';
  return result;
}

// Search compact cutting bands, leaving a real, unsplit full-length offcut.
// Bounded to small jobs with repeated dimensions; larger jobs keep the basic heuristics.
function bandCandidates(p:Project):Result[] {
  if(p.mode!=='sheet'||p.parts.reduce((n,r)=>n+r.quantity,0)>80) return [];
  const buckets=new Map<number,number[]>();
  for(const part of p.parts) {
    const stocks=p.stock.filter(s=>compatible(part,s,false));
    if(!stocks.length||new Set(stocks.map(s=>s.grain)).size!==1) return [];
    const o=orientations(part,stocks[0],false)[0];if(!o)return [];
    const heights=buckets.get(o.w)||[];
    for(let i=0;i<part.quantity;i++) heights.push(o.h);
    buckets.set(o.w,heights);
  }
  if(buckets.size>6) return [];
  const k=p.settings.kerf,t=p.settings.trim;
  const maxHeight=Math.max(...p.stock.map(s=>s.width-2*t));
  const bands=new Set<number>([maxHeight]);
  const allHeights:number[]=[];
  for(const heights of buckets.values()) {
    for(const reversed of [false,true]) {
      const sorted=[...heights].sort((a,b)=>reversed?b-a:a-b);let h=-k;
      for(const value of sorted){h+=value+k;if(h<=maxHeight+EPS)bands.add(h);}
    }
    allHeights.push(...heights);
  }
  const unique=[...new Set(allHeights)];
  for(const a of unique)for(const b of unique)if(a+b+k<=maxHeight+EPS)bands.add(a+b+k);
  const area=p.parts.reduce((s,r)=>s+r.length*r.width*r.quantity,0);
  const lower=area/Math.max(...p.stock.map(s=>s.length-2*t))/p.stock.reduce((s,r)=>s+r.quantity,0);
  const candidates=[...bands].filter(h=>h>=lower-EPS).sort((a,b)=>a-b);
  // Keep evenly spaced candidates if the dimension combinations generate many bands.
  const selected=candidates.length<=16?candidates:candidates.filter((_,i)=>i===0||i===candidates.length-1||Math.floor(i*14/candidates.length)!==Math.floor((i-1)*14/candidates.length));
  const results:Result[]=[];
  for(const band of selected) {
    const stock=p.stock.map(s=>{const width=Math.min(s.width,band+2*t);return {...s,width:s.width-width>EPS&&s.width-width<k-EPS?s.width:width};});
    for(let mask=0;mask<2**buckets.size;mask++)for(let order=0;order<4;order++)for(const split of [false,true]) {
      const r=groupedRun({...p,stock},'mixed',order,split,mask);if(!r)continue;
      for(const l of r.layouts) {
        const original=p.stock.find(s=>s.id===l.stock.id)!;
        const reserved=original.width-l.stock.width;
        if(reserved>EPS) {
          const at=l.stock.width-t;
          l.cuts.unshift({axis:'y',at,from:t,to:original.length-t,kerf:k});
          if(reserved-k>EPS)l.free.push({x:t,y:at+k,w:original.length-2*t,h:reserved-k});
        }
        l.stock=original;
      }
      r.stockMeasure=r.layouts.reduce((s,l)=>s+l.stock.length*l.stock.width,0);
      r.utilization=r.stockMeasure?r.usedMeasure/r.stockMeasure*100:0;
      r.cutCount=r.layouts.reduce((s,l)=>s+l.cuts.length,0);
      r.algorithm='Mixed groups · reserved offcut';
      results.push(r);
    }
  }
  return results;
}

type SearchBudget={remaining:number;deadline:number};

function optimizeMaterial(p:Project,budget:SearchBudget):Result {
  // Mixed guillotine compares the existing edge-to-edge candidate families.
  // Each candidate still has a replayable cut sequence on rectangular blanks.
  if(p.mode==='sheet' && p.settings.algorithm==='strip' && p.settings.stripDirection==='mixed') {
    const result=optimizeMaterial({...p,settings:{...p.settings,algorithm:'auto'}},budget);
    const label=(r:Result):Result=>({...r,algorithm:`Guillotine · mixed directions · ${r.algorithm}`});
    return {...label(result),alternatives:result.alternatives?.map(label)};
  }
  const results: Result[] = [];
  const strategies = p.settings.algorithm === 'auto' ? ['guillotine', 'strip'] as const : [p.settings.algorithm];
  for (const strategy of strategies) for (let order = 0; order < (p.mode === 'linear' ? 1 : p.settings.algorithm==='strip' ? 5 : 4); order++) for (const split of strategy === 'strip' ? [false] : [true, false]) results.push(run(p, strategy, order, split));
  if(p.settings.algorithm==='auto' && p.mode==='sheet') for(const axis of ['x','y'] as const) for(let order=0;order<4;order++) for(const split of [true,false]) {
    const result=groupedRun(p,axis,order,split);if(result) results.push(result);
  }
  if(p.settings.algorithm==='auto')results.push(...bandCandidates(p));
  const largest = (r: Result) => Math.max(0, ...r.layouts.flatMap(l => l.free.map(f => f.w * f.h)));
  const measure=(r:Result)=>{
    r.alignedEdges=0;r.ripAlignedEdges=0;
    for(const l of r.layouts){
      const m=layoutMetrics(l.placements,l.free,p.settings.kerf);
      r.alignedEdges+=m.aligned;r.ripAlignedEdges+=m.rip;
    }
    r.metrics=planMetrics(r,p);
  };
  results.forEach(measure);
  const workshopScore=(r:Result)=>practicalScore(r,p);
  const compare=(a:number,b:number)=>Math.abs(a-b)<EPS?0:a-b;
  // For otherwise equal plans, keep larger panels on the bottom datum and strips above.
  const bottomMoment=(r:Result)=>r.layouts.reduce((sum,l)=>sum+l.placements.reduce((s,a)=>s+(a.w*a.h)**2*a.y,0),0);
  const rank=(a:Result,b:Result) => a.unplaced.length - b.unplaced.length ||
    (p.settings.objective === 'cuts' ? a.cutCount - b.cutCount : 0) || compare(a.stockMeasure,b.stockMeasure) ||
    (p.settings.objective === 'offcut' ? compare(b.metrics!.largestUsableArea,a.metrics!.largestUsableArea)||compare(b.metrics!.offcutValue,a.metrics!.offcutValue)||compare(largest(b),largest(a)) : p.settings.objective === 'cuts' ? a.cutCount - b.cutCount : p.settings.objective==='alignment' ? compare(workshopScore(b),workshopScore(a)) : a.layouts.length - b.layouts.length) || a.cutCount - b.cutCount || compare(largest(b),largest(a)) || compare(bottomMoment(a),bottomMoment(b));
  results.sort(rank);
  let best=results[0];
  if(p.mode==='sheet'&&p.settings.algorithm==='auto'){
    for(let i=0;i<best.layouts.length;i++){
      if(budget.remaining<=0||performance.now()>=budget.deadline)break;
      const sheet=best.layouts[i];
      if(sheet.placements.length>24||sheet.placements.length<2)continue;
      budget.remaining--;
      const sheetDeadline=Math.min(budget.deadline,performance.now()+750);
      for(const grouped of [false,true]){
        const deadline=grouped?sheetDeadline:Math.min(sheetDeadline,performance.now()+375);
        const {layout}=beamLayout(sheet,p.settings,deadline,64,p.parts,grouped);
        if(!layout)continue;
        const layouts=best.layouts.map((l,j)=>i===j?layout:l);
        const candidate:Result={...best,layouts,cutCount:layouts.reduce((s,l)=>s+l.cuts.length,0),algorithm:best.algorithm.includes('Beam search')?best.algorithm:`${best.algorithm} + Beam search`};
        measure(candidate);results.push(candidate);
        // Keep the proven incumbent unless a completed candidate ranks higher.
        if(rank(candidate,best)<0)best=candidate;
      }
    }
  }
  if(p.mode==='sheet'&&p.settings.algorithm!=='strip')for(const source of [...results])for(let boundary=0;boundary<=Math.min(24,Math.max(...source.layouts.map(l=>l.placements.length),0));boundary++){
    const layouts=source.layouts.map(l=>gradedRows(l,p.settings,boundary)??l);
    const candidate:Result={...source,layouts,algorithm:`${source.algorithm} · graded rows`,cutCount:layouts.reduce((s,l)=>s+l.cuts.length,0)};
    measure(candidate);results.push(candidate);
    if(rank(candidate,best)<0)best=candidate;
  }
  return {...best,alternatives:tradeoffPlans(results,best)};
}

function optimizeBase(input:unknown,options:{beamSearch?:boolean}={}):Result {
  const p=validate(input);
  const budget:SearchBudget={remaining:options.beamSearch===false?0:4,deadline:performance.now()+3000};
  const materials=[...new Set(p.parts.map(r=>r.material.trim().toLowerCase()))];
  if(materials.length===1)return optimizeMaterial(p,budget);
  const results:Result[]=materials.map(material=>{
    const parts=p.parts.filter(r=>r.material.trim().toLowerCase()===material);
    const stock=p.stock.filter(r=>r.material.trim().toLowerCase()===material);
    if(stock.length)return optimizeMaterial({...p,parts,stock},budget);
    return {layouts:[],unplaced:parts.flatMap(r=>Array.from({length:r.quantity},()=>r)),stockMeasure:0,usedMeasure:0,utilization:0,cutCount:0,alignedEdges:0,algorithm:'No compatible stock'} satisfies Result;
  });
  const combine=(pieces:Result[]):Result=>{
    const stockMeasure=pieces.reduce((s,r)=>s+r.stockMeasure,0),usedMeasure=pieces.reduce((s,r)=>s+r.usedMeasure,0);
    const r:Result={layouts:pieces.flatMap(r=>r.layouts),unplaced:pieces.flatMap(r=>r.unplaced),stockMeasure,usedMeasure,utilization:stockMeasure?usedMeasure/stockMeasure*100:0,cutCount:pieces.reduce((s,r)=>s+r.cutCount,0),alignedEdges:pieces.reduce((s,r)=>s+(r.alignedEdges||0),0),ripAlignedEdges:pieces.reduce((s,r)=>s+(r.ripAlignedEdges||0),0),algorithm:[...new Set(pieces.map(r=>r.algorithm))].join(' / ')};
    r.metrics=planMetrics(r,p);return r;
  };
  const best=combine(results),candidates=[best];
  for(let i=0;i<results.length;i++)for(const alternative of results[i].alternatives||[])candidates.push(combine(results.map((r,j)=>i===j?alternative:r)));
  const compare=(a:number,b:number)=>Math.abs(a-b)<EPS?0:a-b;
  const largest=(r:Result)=>Math.max(0,...r.layouts.flatMap(l=>l.free.map(f=>f.w*f.h)));
  candidates.sort((a,b)=>a.unplaced.length-b.unplaced.length||(p.settings.objective==='cuts'?a.cutCount-b.cutCount:0)||compare(a.stockMeasure,b.stockMeasure)||
    (p.settings.objective==='alignment'?compare(practicalScore(b,p),practicalScore(a,p)):p.settings.objective==='offcut'?compare(b.metrics!.largestUsableArea,a.metrics!.largestUsableArea)||compare(b.metrics!.offcutValue,a.metrics!.offcutValue)||compare(largest(b),largest(a)):p.settings.objective==='cuts'?a.cutCount-b.cutCount:a.layouts.length-b.layouts.length)||a.cutCount-b.cutCount);
  const selected=candidates[0];selected.alternatives=tradeoffPlans(candidates,selected);return selected;
}

export function optimize(input:unknown,options:{beamSearch?:boolean}={}):Result {
  const p=validate(input),base=optimizeBase(p,options);
  if(!p.sheetSettings||!Object.keys(p.sheetSettings).length)return base;
  return optimizeSheets(p,base,options);
}

export function optimizeSheets(p:Project,base:Result,options:{beamSearch?:boolean;sheetIds?:string[]}={}):Result {
  const layouts:Layout[]=[],unplaced=[...base.unplaced];
  for(const sheet of base.layouts){
    const override=p.sheetSettings?.[sheet.instance];
    if(!override||(options.sheetIds&&!options.sheetIds.includes(sheet.instance))){layouts.push(sheet);continue;}
    const settings={...p.settings,...override,minUsableOffcutWidth:override.minUsableOffcutWidth===null?undefined:override.minUsableOffcutWidth??p.settings.minUsableOffcutWidth};
    const originals=new Map(sheet.placements.map(r=>[r.instance,r]));
    const result=optimizeBase({...p,sheetSettings:undefined,settings,parts:sheet.placements.map(r=>({...r.part,id:r.instance,quantity:1})),stock:[{...sheet.stock,quantity:1}]},options);
    // A preference must not silently remove parts from an already assigned sheet.
    if(result.unplaced.length)throw Error(`${sheet.stock.material}: these parts do not fit this sheet with the selected cutting mode. Try the other strip direction or mixed cuts.`);
    for(const l of result.layouts)layouts.push({...l,instance:sheet.instance,stock:sheet.stock,placements:l.placements.map(r=>({...r,part:originals.get(r.part.id)!.part,instance:originals.get(r.part.id)!.instance}))});
  }
  const result:Result={...base,layouts,unplaced,alternatives:undefined,algorithm:'Per-sheet preferences',cutCount:layouts.reduce((s,l)=>s+l.cuts.length,0),alignedEdges:0,ripAlignedEdges:0};
  for(const l of layouts){const m=layoutMetrics(l.placements,l.free,p.settings.kerf);result.alignedEdges!+=m.aligned;result.ripAlignedEdges!+=m.rip;}
  result.metrics=planMetrics(result,p);return result;
}

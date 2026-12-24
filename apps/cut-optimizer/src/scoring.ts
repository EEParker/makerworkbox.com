import type {Placement,Rect,Project,MaterialRow,Layout,Result} from "./engine.ts";
const EPS=1e-5;
export function minimumOffcutWidth(settings:Project['settings'],parts:MaterialRow[]){
  return settings.minUsableOffcutWidth ?? (parts.length?Math.min(...parts.map(p=>Math.min(p.length,p.width))):0);
}
export function layoutMetrics(placed:Placement[],free:Rect[],kerf:number,minWidth=0){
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
  const largestArea=largest?largest.w*largest.h:0;
  // Discount fragmented waste: a long sliver is less reusable than a broad panel.
  // The reference comes from the job or user override; zero disables this preference.
  const narrowWaste=minWidth<=0?0:free.reduce((sum,r)=>sum+r.w*r.h*(1-Math.min(1,Math.min(r.w,r.h)/minWidth)),0);
  return {aligned,rip,largest,largestArea,narrowWaste,offcutValue:largestArea-narrowWaste};
}

export function balancedScore(count:number,aligned:number,rip:number,offcutArea:number,unused:number,cuts:number){
  return (aligned+2*rip-0.25*cuts)/Math.max(1,count)+2*offcutArea/Math.max(EPS,unused);
}


export function partOrientations(part:MaterialRow,stock:MaterialRow){
  return [false,true].filter(rotated=>part.grain==='none'||(rotated?(part.grain==='length'?'width':'length'):part.grain)===stock.grain)
    .map(rotated=>({rotated,w:rotated?part.width:part.length,h:rotated?part.length:part.width}));
}
export function matchingParts(parts:MaterialRow[],stock:MaterialRow){
  return parts.filter(p=>p.material.trim().toLowerCase()===stock.material.trim().toLowerCase()&&Math.abs(p.thickness-stock.thickness)<EPS);
}
export function offcutAssessment(r:Rect,stock:MaterialRow,parts:MaterialRow[],settings:Project['settings']){
  if(settings.minUsableOffcutWidth!==undefined){
    const ref=settings.minUsableOffcutWidth;
    return {usable:ref===0||Math.min(r.w,r.h)>=ref-EPS,fitness:ref===0?1:Math.min(1,Math.min(r.w,r.h)/ref)};
  }
  let fitness=0,usable=false;
  for(const p of matchingParts(parts,stock))for(const o of partOrientations(p,stock)){
    // Exact edges need no saw cut; otherwise leave enough space for the blade.
    const fits=(available:number,needed:number)=>Math.abs(available-needed)<EPS||available>=needed+settings.kerf-EPS;
    if(fits(r.w,o.w)&&fits(r.h,o.h))usable=true;
    const capacity=(available:number,needed:number)=>Math.abs(available-needed)<EPS?1:Math.min(1,Math.max(0,available-settings.kerf)/needed);
    fitness=Math.max(fitness,capacity(r.w,o.w)*capacity(r.h,o.h));
  }
  return {usable,fitness};
}
export type PlanMetrics={usableArea:number;largestUsableArea:number;offcutValue:number;setupChanges:number;directionChanges:number;distinctSettings:number;cutLength:number};
export function cuttingEffort(layout:Layout,p:Project){
  const t=p.settings.trim,linear=p.mode==='linear';
  const leaves:Rect[]=[{x:t,y:linear?0:t,w:layout.stock.length-2*t,h:linear?1:layout.stock.width-2*t}];
  let last='',lastAxis='',setupChanges=0,directionChanges=0,cutLength=0;
  const settings=new Set<string>();
  for(const c of layout.cuts){
    const near=(a:number,b:number)=>Math.abs(a-b)<EPS;
    const i=leaves.findIndex(r=>c.axis==='x'?near(r.y,c.from)&&near(r.y+r.h,c.to)&&c.at>=r.x-EPS&&c.at+c.kerf<=r.x+r.w+EPS:near(r.x,c.from)&&near(r.x+r.w,c.to)&&c.at>=r.y-EPS&&c.at+c.kerf<=r.y+r.h+EPS);
    if(i<0)throw Error('Cut sequence does not span an available rectangle.');
    const r=leaves.splice(i,1)[0],distance=c.at-(c.axis==='x'?r.x:r.y);
    const key=`${c.axis}:${distance.toFixed(4)}`;settings.add(key);
    if(last&&key!==last)setupChanges++;
    if(lastAxis&&lastAxis!==c.axis)directionChanges++;
    last=key;lastAxis=c.axis;cutLength+=linear?layout.stock.width:c.to-c.from;
    if(c.axis==='x')leaves.push({...r,w:distance},{...r,x:c.at+c.kerf,w:r.x+r.w-c.at-c.kerf});
    else leaves.push({...r,h:distance},{...r,y:c.at+c.kerf,h:r.y+r.h-c.at-c.kerf});
  }
  return {setupChanges,directionChanges,distinctSettings:settings.size,cutLength};
}
export function planMetrics(r:Result,p:Project):PlanMetrics{
  const out:PlanMetrics={usableArea:0,largestUsableArea:0,offcutValue:0,setupChanges:0,directionChanges:0,distinctSettings:0,cutLength:0};
  for(const l of r.layouts){
    const effort=cuttingEffort(l,p);
    for(const key of ['setupChanges','directionChanges','distinctSettings','cutLength'] as const)out[key]+=effort[key];
    let largestValue=0,totalValue=0,loss=0;
    for(const f of l.free){
      const area=f.w*f.h;
      const a=p.mode==='linear'?{usable:f.w>=50,fitness:Math.min(1,f.w/50)}:offcutAssessment(f,l.stock,p.parts,p.settings);
      if(a.usable){out.usableArea+=area;out.largestUsableArea=Math.max(out.largestUsableArea,area);}
      const value=area*a.fitness*a.fitness;
      largestValue=Math.max(largestValue,value);totalValue+=value;loss+=area-value;
    }
    out.offcutValue+=largestValue+0.2*(totalValue-largestValue)-loss;
  }
  return out;
}
export function practicalScore(r:Result,p:Project){
  const m=r.metrics??planMetrics(r,p),count=r.layouts.reduce((n,l)=>n+l.placements.length,0);
  const perimeter=r.layouts.reduce((n,l)=>n+2*(l.stock.length+l.stock.width),0);
  const upperOffcuts=p.mode==='sheet'?r.layouts.reduce((sum,l)=>sum+l.free.reduce((s,f)=>s+f.w*f.h*(f.y+f.h/2)/l.stock.width,0),0)/Math.max(1,r.stockMeasure-r.usedMeasure):0;
  return 1.5*upperOffcuts+balancedScore(count,r.alignedEdges||0,r.ripAlignedEdges||0,m.offcutValue,r.stockMeasure-r.usedMeasure,r.cutCount)
    -(0.15*m.setupChanges+0.1*m.directionChanges)/Math.max(1,count)-0.1*m.cutLength/Math.max(1,perimeter);
}
// Retain tradeoffs only among plans placing the same number of parts using the same stock area.
export function tradeoffPlans(candidates:Result[],preferred:Result,limit=4):Result[]{
  const vector=(r:Result)=>[r.cutCount,r.metrics!.setupChanges,r.metrics!.directionChanges,r.metrics!.cutLength,-r.metrics!.usableArea,-r.metrics!.largestUsableArea,-r.metrics!.offcutValue,-(r.alignedEdges||0),-(r.ripAlignedEdges||0)];
  const seen=new Set<string>(),front:Result[]=[];
  for(const r of candidates){
    if(!r.metrics||r.unplaced.length!==preferred.unplaced.length||Math.abs(r.stockMeasure-preferred.stockMeasure)>EPS)continue;
    const v=vector(r),key=v.map(n=>n.toFixed(4)).join(',');if(seen.has(key))continue;seen.add(key);
    const dominates=(a:number[],b:number[])=>a.every((n,i)=>n<=b[i]+EPS)&&a.some((n,i)=>n<b[i]-EPS);
    if(front.some(f=>dominates(vector(f),v)))continue;
    for(let i=front.length-1;i>=0;i--)if(dominates(v,vector(front[i])))front.splice(i,1);
    front.push(r);
  }
  const choices=[preferred,...[...front].sort((a,b)=>a.cutCount-b.cutCount),...[...front].sort((a,b)=>b.metrics!.largestUsableArea-a.metrics!.largestUsableArea),...[...front].sort((a,b)=>a.metrics!.setupChanges-b.metrics!.setupChanges)];
  // Keep distinct extremes first, then fill in balanced alternatives.
  const extremes=[preferred,[...front].sort((a,b)=>a.cutCount-b.cutCount)[0],[...front].sort((a,b)=>b.metrics!.largestUsableArea-a.metrics!.largestUsableArea)[0],[...front].sort((a,b)=>a.metrics!.setupChanges-b.metrics!.setupChanges)[0],...choices];
  const selected:Result[]=[],keys=new Set<string>();
  for(const r of extremes){if(!r)continue;const key=vector(r).map(n=>n.toFixed(4)).join(',');if(keys.has(key))continue;keys.add(key);const {alternatives,...flat}=r;selected.push(flat);if(selected.length===limit)break;}
  return selected;
}

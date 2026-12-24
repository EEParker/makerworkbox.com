import type {Project,MaterialRow,Rect,Cut,Placement,Layout} from "./engine.ts";
import {layoutMetrics,practicalScore,partOrientations} from "./scoring.ts";

const EPS=1e-5;
type Item={part:MaterialRow;instance:string};
type State={free:Rect[];placed:Placement[];cuts:Cut[];remaining:Item[]};
const options=partOrientations;
function fits(r:Rect,w:number,h:number,k:number){
  const x=r.w-w,y=r.h-h;
  return x>=-EPS&&y>=-EPS&&(x<EPS||x>=k-EPS)&&(y<EPS||y>=k-EPS);
}
export function beamLayout(input:Layout, settings:Project["settings"], deadline:number, width=64, referenceParts:MaterialRow[]=input.placements.map(p=>p.part), grouped=true){
  const start=performance.now(),stock=input.stock,k=settings.kerf,t=settings.trim;
  const items=input.placements.map(({part,instance})=>({part,instance}));
  if(items.length===0||items.length>24||performance.now()>=deadline)return {layout:undefined,expanded:0,limited:true};
  const used=items.reduce((s,r)=>s+r.part.length*r.part.width,0),unused=stock.length*stock.width-used;
  const bands=new Set([stock.width-2*t]);
  const byWidth=new Map<number,number[]>();
  for(const item of items){const o=options(item.part,stock)[0];if(!o)continue;const hs=byWidth.get(o.w)||[];hs.push(o.h);byWidth.set(o.w,hs);}
  for(const hs of byWidth.values()){
    let sum=-k;for(const h of hs.sort((a,b)=>b-a)){sum+=h+k;if(sum<=stock.width-2*t-k)bands.add(sum);}
  }
  let frontier:State[]=[...bands].filter(h=>h*(stock.length-2*t)>=used-EPS).map(h=>({
    remaining:items,placed:[],free:[{x:t,y:t,w:stock.length-2*t,h}],
    cuts:h<stock.width-2*t-EPS?[{axis:'y' as const,at:t+h,from:t,to:stock.length-t,kerf:k}]:[],
  }));
  // Reserved offcuts are retained separately so they cannot be consumed while packing the band.
  type BeamState=State&{reserve:Rect[]};
  let states:BeamState[]=frontier.map(s=>({...s,reserve:s.cuts.length?[{x:t,y:s.cuts[0].at+k,w:stock.length-2*t,h:stock.width-t-s.cuts[0].at-k}]:[]}));
  const project:Project={version:1,name:'Search',mode:'sheet',units:'mm',settings,parts:referenceParts,stock:[stock]};
  const scores=new WeakMap<BeamState,number>();
  const score=(s:BeamState)=>{
    const cached=scores.get(s);if(cached!==undefined)return cached;
    const free=[...s.free,...s.reserve],m=layoutMetrics(s.placed,free,k);
    const value=practicalScore({layouts:[{...input,placements:s.placed,free,cuts:s.cuts}],unplaced:[],stockMeasure:stock.length*stock.width,usedMeasure:used,utilization:0,algorithm:'Beam search',cutCount:s.cuts.length,alignedEdges:m.aligned,ripAlignedEdges:m.rip},project);
    scores.set(s,value);return value;
  };
  const levels:BeamState[][]=Array.from({length:items.length+1},()=>[]);
  levels[0]=states;
  let expanded=0,depth=0,limited=false,best:BeamState|undefined;
  let groupedExpanded=0;
  search: for(;depth<items.length;depth++){
    states=levels[depth].sort((a,b)=>score(b)-score(a)||a.cuts.length-b.cuts.length).slice(0,width);
    const seen=new Set<string>();
    for(const s of states){
      type Block={w:number;h:number;members:Placement[];internal:Cut[];ids:Set<string>};
      const blocks:Block[]=[],geometries=new Set<string>();
      for(let pi=0;pi<s.remaining.length;pi++){
        const item=s.remaining[pi],geometry=[item.part.length,item.part.width,item.part.grain].join(',');
        if(geometries.has(geometry))continue;geometries.add(geometry);
        for(const o of options(item.part,stock)){
          const first={part:item.part,instance:item.instance,x:0,y:0,...o};
          blocks.push({w:o.w,h:o.h,members:[first],internal:[],ids:new Set([item.instance])});
          if(!grouped)continue;
          const pairs=new Set<string>();
          for(let pj=pi+1;pj<s.remaining.length;pj++)for(const q of options(s.remaining[pj].part,stock)){
            const other=s.remaining[pj],key=[q.w,q.h,other.part.grain,q.rotated].join(',');
            if(pairs.has(key))continue;pairs.add(key);
            if(Math.abs(o.h-q.h)<EPS)blocks.push({w:o.w+k+q.w,h:o.h,members:[first,{part:other.part,instance:other.instance,x:o.w+k,y:0,...q}],internal:[{axis:'x',at:o.w,from:0,to:o.h,kerf:k}],ids:new Set([item.instance,other.instance])});
            if(Math.abs(o.w-q.w)<EPS)blocks.push({w:o.w,h:o.h+k+q.h,members:[first,{part:other.part,instance:other.instance,x:0,y:o.h+k,...q}],internal:[{axis:'y',at:o.h,from:0,to:o.w,kerf:k}],ids:new Set([item.instance,other.instance])});
          }
        }
      }
      for(const block of blocks)for(let fi=0;fi<s.free.length;fi++)for(const vertical of [false,true]){
        if(++expanded>75000||performance.now()>deadline){limited=true;break search;}
        const r=s.free[fi],o=block;if(!fits(r,o.w,o.h,k))continue;
        const free=s.free.filter((_,i)=>i!==fi),cuts=[...s.cuts],dx=r.w-o.w,dy=r.h-o.h;
        const push=(x:number,y:number,w:number,h:number)=>{if(w>EPS&&h>EPS)free.push({x,y,w,h});};
        const cx=(h:number)=>{if(dx>EPS)cuts.push({axis:'x',at:r.x+o.w,from:r.y,to:r.y+h,kerf:k});};
        const cy=(w:number)=>{if(dy>EPS)cuts.push({axis:'y',at:r.y+o.h,from:r.x,to:r.x+w,kerf:k});};
        if(vertical){cx(r.h);cy(o.w);push(r.x+o.w+k,r.y,dx-k,r.h);push(r.x,r.y+o.h+k,o.w,dy-k);}
        else{cy(r.w);cx(o.h);push(r.x,r.y+o.h+k,r.w,dy-k);push(r.x+o.w+k,r.y,dx-k,o.h);}
        for(const c of block.internal)cuts.push({...c,at:c.at+(c.axis==='x'?r.x:r.y),from:c.from+(c.axis==='x'?r.y:r.x),to:c.to+(c.axis==='x'?r.y:r.x)});
        const remaining=s.remaining.filter(i=>!block.ids.has(i.instance));
        if(remaining.some(i=>!free.some(rect=>options(i.part,stock).some(q=>fits(rect,q.w,q.h,k)))))continue;
        const placed=[...s.placed,...block.members.map(p=>({...p,x:p.x+r.x,y:p.y+r.y}))];
        const candidate={free,cuts,remaining,placed,reserve:s.reserve};
        // Include the sequence: identical geometry can have different setup costs.
        const key=JSON.stringify([remaining.map(i=>i.instance).sort(),placed.map(r=>[r.x,r.y,r.w,r.h,r.rotated]).sort(),free,s.reserve,cuts]);
        if(seen.has(key))continue;seen.add(key);
        if(block.members.length>1)groupedExpanded++;
        if(!remaining.length){if(!best||score(candidate)>score(best)+EPS||(Math.abs(score(candidate)-score(best))<EPS&&cuts.length<best.cuts.length))best=candidate;continue;}
        const target=levels[placed.length];target.push(candidate);
        if(target.length>width*4){target.sort((a,b)=>score(b)-score(a)||a.cuts.length-b.cuts.length);target.length=width;}
      }
    }
    levels[depth]=[];
  }
  const layout=best?{stock,instance:input.instance,placements:best.placed,free:[...best.free,...best.reserve],cuts:best.cuts}:undefined;
  return {layout,ms:performance.now()-start,expanded,groupedExpanded,depth,limited};
}

import type {Layout, Placement, Project, Rect} from './engine.ts';

// Repack existing aligned rows, widest first, without rotating any part.
// Rebuild the guillotine sequence so adjacent unused space remains one offcut.
export function gradedRows(input:Layout, settings:Project['settings'], reserveAt=0):Layout|null {
  const k=settings.kerf,t=settings.trim,eps=1e-5;
  const rows:Placement[][]=[];
  for(const part of input.placements){
    let row=rows.find(r=>Math.abs(r[0].y-part.y)<eps);
    if(!row){row=[];rows.push(row);}
    row.push(part);
  }
  if(rows.length<2 || rows.some(row=>row.some(p=>Math.abs(p.h-row[0].h)>eps)))return null;
  const width=(row:Placement[])=>row.reduce((s,p)=>s+p.w+k,-k);
  rows.sort((a,b)=>width(b)-width(a)||b[0].h-a[0].h);
  const height=rows.reduce((s,row)=>s+row[0].h+k,-k);
  const usable:Rect={x:t,y:t,w:input.stock.length-2*t,h:input.stock.width-2*t};
  const fits=(a:number,b:number)=>Math.abs(a-b)<eps||a>=b+k-eps;
  if(!fits(usable.h,height)||!fits(usable.w,width(rows[0])))return null;
  const out:Layout={...input,placements:[],cuts:[],free:[]};
  function split(r:Rect,axis:'x'|'y',extent:number):[Rect,Rect|null]{
    const size=axis==='x'?r.w:r.h;
    if(Math.abs(size-extent)<eps)return [r,null];
    out.cuts.push({axis,at:(axis==='x'?r.x:r.y)+extent,from:axis==='x'?r.y:r.x,to:axis==='x'?r.y+r.h:r.x+r.w,kerf:k});
    const near=axis==='x'?{...r,w:extent}:{...r,h:extent};
    const far=axis==='x'?{...r,x:r.x+extent+k,w:size-extent-k}:{...r,y:r.y+extent+k,h:size-extent-k};
    return [near,far.w>eps&&far.h>eps?far:null];
  }
  let remaining=usable;
  for(let i=0;i<rows.length;i++){
    const row=rows[i].sort((a,b)=>a.x-b.x),w=width(row);
    if(!fits(remaining.w,w))return null;
    if(i===reserveAt){
      const [column,right]=split(remaining,'x',w);
      if(right)out.free.push(right);
      remaining=column;
    }
    const [strip,above]=split(remaining,'y',row[0].h);
    let rest=strip;
    for(const part of row){
      const [piece,next]=split(rest,'x',part.w);
      out.placements.push({...part,...piece});
      if(next)rest=next;
    }
    const used=row.reduce((s,p)=>s+p.w+k,-k);
    if(strip.w-used-k>eps)out.free.push({x:strip.x+used+k,y:strip.y,w:strip.w-used-k,h:strip.h});
    if(above){if(i===rows.length-1)out.free.push(above);else remaining=above;}
  }
  return out;
}

import type {Layout,Rect} from './engine.ts';

export function cutMeasurements(layout:Layout,trim:number,linear=false){
  const leaves:(Rect & {source:string})[]=[{source:"trimmed sheet",x:trim,y:linear?0:trim,w:layout.stock.length-2*trim,h:linear?1:layout.stock.width-2*trim}];
  const near=(a:number,b:number)=>Math.abs(a-b)<1e-5;
  return layout.cuts.map((c,i)=>{
    const index=leaves.findIndex(r=>c.axis==='x'
      ?near(r.y,c.from)&&near(r.y+r.h,c.to)&&c.at>=r.x-1e-5&&c.at+c.kerf<=r.x+r.w+1e-5
      :near(r.x,c.from)&&near(r.x+r.w,c.to)&&c.at>=r.y-1e-5&&c.at+c.kerf<=r.y+r.h+1e-5);
    if(index<0)throw Error('Cannot measure a cut outside the current blank.');
    const blank=leaves.splice(index,1)[0];
    const distance=c.at-(c.axis==='x'?blank.x:blank.y);
    if(c.axis==='x')leaves.push({...blank,w:distance,source:`cut ${i+1}, left piece`},{...blank,x:c.at+c.kerf,w:blank.w-distance-c.kerf,source:`cut ${i+1}, right remainder`});
    else leaves.push({...blank,h:distance,source:`cut ${i+1}, bottom piece`},{...blank,y:c.at+c.kerf,h:blank.h-distance-c.kerf,source:`cut ${i+1}, top remainder`});
    return {distance,blank,datum:c.axis==='x'?'left':'bottom'};
  });
}

// Consolidate adjacent segments only when their actual reference edges agree.
// Equal displayed sizes alone do not imply the same cut or setup.
export function sharedCutMeasurements(layout:Layout,trim:number,linear=false){
  const measurements=cutMeasurements(layout,trim,linear);
  const groups=layout.cuts.map((cut,index)=>({...cut,measurement:measurements[index],indices:[index]}));
  const near=(a:number,b:number)=>Math.abs(a-b)<1e-5;
  for(let i=0;i<groups.length;i++)for(let j=i+1;j<groups.length;){
    const a=groups[i],b=groups[j];
    if(a.axis===b.axis&&near(a.at,b.at)&&near(a.kerf,b.kerf)&&near(a.measurement.distance,b.measurement.distance)
      &&Math.max(a.from,b.from)<=Math.min(a.to,b.to)+Math.max(a.kerf,b.kerf)+1e-5){
      a.from=Math.min(a.from,b.from);a.to=Math.max(a.to,b.to);a.indices.push(...b.indices);groups.splice(j,1);j=i+1;
    }else j++;
  }
  return groups;
}

export function needsInteriorDimension(layout:Layout,cut:ReturnType<typeof sharedCutMeasurements>[number]){
  const near=(a:number,b:number)=>Math.abs(a-b)<1e-5;
  const m=cut.measurement;
  // Compare the measured distance, not the saw's travel along the cut.
  // A long or merged cut can still repeat a finished panel dimension.
  return !layout.placements.some(p=>cut.axis==='x'
    ?near(p.x,m.blank.x)&&near(p.w,m.distance)&&p.y<cut.to-1e-5&&p.y+p.h>cut.from+1e-5
    :near(p.y,m.blank.y)&&near(p.h,m.distance)&&p.x<cut.to-1e-5&&p.x+p.w>cut.from+1e-5);
}

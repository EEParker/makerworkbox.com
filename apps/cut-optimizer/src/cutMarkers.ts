import type {Layout} from './engine.ts';

export function cutMarkers(layout:Layout,height:number,linear=false,minRadius=0){
  return layout.cuts.map(c=>{
    const radius=Math.max(12,minRadius);
    const span=linear?height:c.to-c.from;
    const along=Math.min(span/2,Math.max(radius*3.5,span*.25));
    return c.axis==='x'
      ?{cx:c.at,cy:linear?along:height-c.from-along,radius,compact:span<radius*8}
      :{cx:c.from+along,cy:height-c.at,radius,compact:span<radius*8};
  });
}

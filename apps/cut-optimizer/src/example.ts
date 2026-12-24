import type { Project, MaterialRow, Grain } from './engine';
const row = (id: string, label: string, length: number, width: number, thickness: number, quantity = 1, grain: Grain = 'length'): MaterialRow => ({ id, label, length, width, thickness, quantity, grain, material: thickness === 19.05 ? 'Birch · ¾ inch' : 'Birch · ½ inch' });
export const example: Project = {
  version: 1, name: 'Sample cabinet', mode: 'sheet', units: 'mm',
  settings: { kerf: 1.6, trim: 0, algorithm: 'auto', objective: 'alignment' },
  parts: [row('top','Top & base',596.9,596.9,19.05,2),row('side','Cabinet sides',596.9,439.5,19.05,2,'width'),row('back','Flush back',558.8,439.5,19.05,1,'width'),row('upper-face','Tool drawer face',552.45,152.4,19.05),row('lower-face','Filament drawer face',552.45,277.575,19.05),row('stretcher','Caster stretchers',555.625,100,12.7,2),row('bottom','Drawer bottoms',533.4,531.4,12.7,2),row('upper-side','Tool drawer sides',531.4,127,12.7,2),row('upper-end','Tool drawer ends',508,127,12.7,2),row('lower-side','Filament drawer sides',531.4,239.475,12.7,2),row('lower-end','Filament drawer ends',508,239.475,12.7,2)],
  stock: [row('sheet-main','4 × 8 sheet',2438.4,1219.2,19.05),row('sheet-drawer','4 × 8 sheet',2438.4,1219.2,12.7)],
};
export const linearExample: Project = { version:1, name:'Workshop frame', mode:'linear', units:'mm',settings:{kerf:2,trim:5,algorithm:'auto',objective:'material'},parts:[{id:'rail',label:'Long rail',material:'Aluminum extrusion',thickness:20,width:20,length:700,quantity:4,grain:'none'},{id:'cross',label:'Cross member',material:'Aluminum extrusion',thickness:20,width:20,length:450,quantity:6,grain:'none'}],stock:[{id:'bar',label:'Stock bar',material:'Aluminum extrusion',thickness:20,width:20,length:3000,quantity:3,grain:'none'}] };

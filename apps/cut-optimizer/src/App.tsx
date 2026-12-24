import {offcutAssessment} from './scoring';
import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowLeftRight, MoveHorizontal, MoveVertical, RotateCw, ArrowUpRight, Box, Check, FileJson, FolderOpen, Layers3, Leaf, LoaderCircle, Maximize2, Moon, Sun, Pencil, Play, Plus, Printer, Ruler, Settings2, ShieldCheck, Trash2, Upload, X } from 'lucide-react';
import type { Project, MaterialRow, Layout, Placement, Result } from './engine';
import { validate } from './engine';
import { example, linearExample } from './example';
import { download, exportCsv, importProject } from './io';
import SawProfiles, {readProfiles, saveProfiles, type BladeProfile} from './SawProfiles';
import DimensionInput from './DimensionInput';
import {fractionalInches} from './units';
import {sharedCutMeasurements,needsInteriorDimension} from './cutMeasurements';
import printStyles from './print.css?inline';
import {materialColor, materialKey, colorInk} from './materialColors';

type Saved = { id: string; project: Project };
const STORAGE = 'cutcraft.projects.v1';
function readSaved(): Saved[] { try { const saved = JSON.parse(localStorage.getItem(STORAGE) || '[]'); return Array.isArray(saved) ? saved.filter(s => { try { validate(s.project); return typeof s.id === 'string'; } catch { return false; } }) : []; } catch { return []; } }
const initial = readSaved();
const uid = () => crypto.randomUUID();
const pieceId=(index:number)=>`P${String(index+1).padStart(2,'0')}`;
function pieceName(label:string,index:number){
  const prefix=label.match(/^(\d+)\s*[.·-]?\s+/);
  return (prefix&&Number(prefix[1])===index+1?label.slice(prefix[0].length):label).replace(/\s*—\s*board$/i,'');
}


function GrainButton({value,label,stock,onChange}:{value:MaterialRow['grain'];label:string;stock:boolean;onChange:(value:MaterialRow['grain'])=>void}) {
  const states = ['length','width','none'] as const;
  const next = states[(states.indexOf(value)+1)%states.length];
  const names = {length:'Horizontal — along length',width:'Vertical — along width',none:stock?'No grain':'Free rotation'};
  const Icon = value==='length'?MoveHorizontal:value==='width'?MoveVertical:RotateCw;
  return <button type="button" className="grain-button" data-grain={value} aria-label={`${label} grain: ${names[value]}. Switch to ${names[next]}`} title={`${names[value]}. Click to switch to ${names[next]}.`} onClick={()=>onChange(next)}><Icon size={18} aria-hidden="true"/></button>;
}

export default function App() {
  const [printPreview,setPrintPreview]=useState(false);
  const [theme,setTheme]=useState<'light'|'dark'>(()=>{try{const t=localStorage.getItem('cutcraft.theme');if(t==='dark'||t==='light')return t;}catch{}return matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';});
  const [profiles,setProfiles]=useState<BladeProfile[]>(readProfiles);
  const [activeBlade,setActiveBlade]=useState(initial[0]?.project.settings.bladeProfileId || '');
  const [pendingFields,setPendingFields]=useState<Set<string>>(new Set());
  const dimensionPending=(key:string,pending:boolean)=>setPendingFields(prev=>{if(prev.has(key)===pending)return prev;const next=new Set(prev);if(pending)next.add(key);else next.delete(key);return next;});
  useEffect(()=>{document.documentElement.dataset.theme=theme;},[theme]);
  const toggleTheme=()=>{const next=theme==='dark'?'light':'dark';setTheme(next);try{localStorage.setItem('cutcraft.theme',next);}catch{}};
  const [library, setLibrary] = useState<Saved[]>(initial);
  const [projectId, setProjectId] = useState(initial[0]?.id || uid());
  const [project, setProject] = useState<Project>(initial[0]?.project || structuredClone(example));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tab, setTab] = useState<'layout' | 'parts' | 'stock'>('parts');
  const [calculated, setResult] = useState<Result | null>(null);
  const [choice,setChoice]=useState(0);
  const plans=calculated?.alternatives?.length?calculated.alternatives:calculated?[calculated]:[];
  const result=plans[choice]??calculated;
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [storageError, setStorageError] = useState('');
  const [svgScales,setSvgScales]=useState<Record<string,number>>({});
  const [hoverOffcut,setHoverOffcut]=useState<string|null>(null);
  const [pinnedOffcut,setPinnedOffcut]=useState<string|null>(null);
  const [selected, setSelected] = useState<Placement | null>(null);
  const [modal, setModal] = useState<'import' | 'integration' | 'tools' | null>(null);
  const [paste, setPaste] = useState(''), [importError, setImportError] = useState('');
  const [showCuts, setShowCuts] = useState(true), [zoomed, setZoomed] = useState<string | null>(null);
  const worker = useRef<Worker | null>(null);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(()=>{
    const observer=new ResizeObserver(entries=>{
      setSvgScales(previous=>{const next={...previous};let changed=false;for(const entry of entries){const svg=entry.target as SVGSVGElement;const scale=Math.min(svg.clientWidth/svg.viewBox.baseVal.width,svg.clientHeight/svg.viewBox.baseVal.height);const key=svg.dataset.sheet!;if(scale>0&&Math.abs((next[key]??0)-scale)>.001){next[key]=scale;changed=true;}}return changed?next:previous;});
    });
    document.querySelectorAll<SVGSVGElement>('.sheet-svg').forEach(svg=>observer.observe(svg));
    return ()=>observer.disconnect();
  },[result,tab,zoomed,printPreview]);
  useEffect(()=>{setHoverOffcut(null);setPinnedOffcut(null);},[result]);
  const linear = project.mode === 'linear', factor = project.units === 'in' ? 25.4 : 1;
  const fmt = (n: number) => project.units==='in'&&project.inchFormat==='fraction'?fractionalInches(n,project.fractionPrecision??64):Number((n / factor).toFixed(project.units === 'in' ? 3 : 2)).toLocaleString();
  const unit = project.units === 'in' ? 'in' : 'mm';
  const total = project.parts.reduce((s,r) => s + r.quantity, 0);
  const update = (p: Project) => { worker.current?.terminate(); if (timeout.current) clearTimeout(timeout.current); setBusy(false); setResult(null); setSelected(null); setError(''); setActiveBlade(p.settings.bladeProfileId || ''); setProject(p); };
  const cancel = () => { worker.current?.terminate(); if (timeout.current) clearTimeout(timeout.current); setBusy(false); };
  const calculate = (sheetBase?:Result,sheetIds?:string[],stayOnTab=false) => {
    if(pendingFields.size){setError('Finish or correct the highlighted dimension fields before optimizing. Press Escape in a field to discard an edit.');return;}
    cancel(); setError(''); setSelected(null);
    try { validate(project); } catch (e) { setError((e as Error).message); return; }
    setBusy(true);
    const w = new Worker(new URL('./optimizer.worker.ts', import.meta.url), { type: 'module' }); worker.current = w;
    w.onmessage = ({data}) => { cancel(); if (data.error) setError(data.error); else {setResult(data.result);setChoice(0); if(!stayOnTab)setTab('layout');} };
    w.onerror = () => { cancel(); setError('The optimizer stopped unexpectedly. Try a smaller project.'); };
    timeout.current = setTimeout(() => { cancel(); setError('Optimization exceeded 20 seconds. Reduce the number of pieces or select one algorithm.'); }, 20000);
    w.postMessage(sheetBase?{project,sheetBase,sheetIds}:project);
  };
  useEffect(() => {
    const next = [{id: projectId, project}, ...library.filter(s => s.id !== projectId)];
    try { validate(project); localStorage.setItem(STORAGE, JSON.stringify(next)); setStorageError(''); }
    catch (e) { setStorageError(e instanceof Error && /quota|storage|access/i.test(e.message) ? 'Browser storage is unavailable. Export JSON to keep your work.' : 'Finish valid dimensions to save this edit.'); }
  }, [project, projectId, library]);
  useEffect(() => () => { worker.current?.terminate(); if (timeout.current) clearTimeout(timeout.current); }, []);
  const load = (p: Project) => { setLibrary(readSaved()); setProjectId(uid()); update(structuredClone(p)); setTab('parts'); };
  const importText = (text: string) => { try { load(importProject(text, project)); setModal(null); setPaste(''); setImportError(''); } catch(e) { setImportError((e as Error).message); setModal('import'); } };
  const grainRecalculate=useRef(false);
  const editRow = (group: 'parts' | 'stock', id: string, field: keyof MaterialRow, value: string | number | undefined) => {
    grainRecalculate.current=field==='grain';
    update({ ...project, [group]: project[group].map(r => r.id === id ? { ...r, [field]: value } : r) });
  };
  useEffect(()=>{
    if(!grainRecalculate.current)return;
    grainRecalculate.current=false;
    const timer=setTimeout(()=>calculate(undefined,undefined,true),350);
    return ()=>clearTimeout(timer);
  },[project]);
  const focusRow = useRef<string | null>(null);
  useEffect(() => {
    if (focusRow.current === null || tab === 'layout') return;
    const input = Array.from(document.querySelectorAll<HTMLInputElement>('input[data-row-id]'))
      .find(el => el.dataset.rowId === focusRow.current);
    focusRow.current = null;
    input?.focus({preventScroll:true});
    input?.select();
    input?.scrollIntoView({block:'center',inline:'nearest'});
  }, [tab, project]);
  function editPart(id: string) {
    focusRow.current = id;
    setZoomed(null);
    setTab('parts');
  }
  const addRow = (group: 'parts' | 'stock') => {
    const source = project[group].at(-1) || project.stock[0] || example.stock[0];
    const id = uid();
    focusRow.current = id;
    update({ ...project, [group]: [...project[group], {...source, id, label: group === 'parts' ? 'New part' : 'New stock', quantity:1}] });
  };
  const setting = (key: keyof Project['settings'], value: string | number | undefined) => setProject({...project,settings:{...project.settings,[key]:value,...(key==='kerf'?{bladeProfileId:undefined}:{})}});
  const preferencesKey=JSON.stringify([project.settings,project.sheetSettings]);
  const previousPreferences=useRef(preferencesKey);
  const previousGlobal=useRef(JSON.stringify(project.settings));
  useEffect(()=>{
    if(previousPreferences.current===preferencesKey)return;
    const sameGlobal=previousGlobal.current===JSON.stringify(project.settings);
    const oldSheets=JSON.parse(previousPreferences.current)[1]??{};
    const changedSheets=Object.keys(project.sheetSettings??{}).filter(id=>JSON.stringify(oldSheets[id])!==JSON.stringify(project.sheetSettings?.[id]));
    cancel();setError('');
    const timer=setTimeout(()=>{
      previousPreferences.current=preferencesKey;previousGlobal.current=JSON.stringify(project.settings);
      calculate(sameGlobal&&result?result:undefined,changedSheets);
    },350);
    return ()=>clearTimeout(timer);
  },[preferencesKey]);
  const sheetSetting=(id:string,key:string,value:unknown)=>setProject(p=>({...p,sheetSettings:{...p.sheetSettings,[id]:{...p.sheetSettings?.[id],[key]:value}}}));
  const applyBlade=(p:BladeProfile)=>{update({...project,settings:{...project.settings,kerf:p.kerf,bladeProfileId:p.id}});setModal(null);};
  const exportOffcuts = () => {
    if (!result) return;
    const stock = result.layouts.flatMap(l => l.free.filter(r => linear?r.w>=50:offcutAssessment(r,l.stock,project.parts,project.settings).usable).map((r,i) => ({ ...l.stock,id:`${l.instance}-offcut-${i}`,label:`Offcut · ${l.stock.label}`,length:r.w,width:linear ? l.stock.width : r.h,quantity:1 })));
    if (!stock.length) { setError('No offcuts meet the usable size preference.'); return; }
    download('kerfpath-offcuts.json', JSON.stringify({...project,name:`${project.name} · offcuts`,stock},null,2));
  };

  function table(group: 'parts' | 'stock') {
    return <section className="table-card row-editor"><div className="section-heading"><div><h2>{group === 'parts' ? 'Parts' : 'Available material'}</h2><p>{group === 'parts' ? 'Edit names, dimensions and quantities in the table. Blade clearance is added automatically.' : 'Add full sheets, boards, or offcuts. Quantities are finite.'}</p></div><button className="primary add-row" onClick={() => addRow(group)}><Plus size={16}/> Add {group === 'parts' ? 'part' : 'stock'}</button></div>
    <div className="table-scroll"><table><thead><tr><th className="row-number">#</th><th>Name</th><th>Material</th><th>Thickness <small>{unit}</small></th><th>Length <small>{unit}</small></th><th>Width <small>{unit}</small></th><th>Qty</th>{!linear && <th>Grain</th>}<th><span className="sr-only">Actions</span></th></tr></thead><tbody>{project[group].map((r,i) => <tr key={r.id}><td className="row-number"><i style={{background:materialColor(project,r.material)}}/>{pieceId(i)}</td><td data-field="Name"><input data-row-id={r.id} aria-label={`${group} ${i+1} name`} value={r.label} onChange={e=>editRow(group,r.id,'label',e.target.value)}/></td><td data-field="Material"><input aria-label={`${r.label} material`} list="materials" value={r.material} onChange={e=>editRow(group,r.id,'material',e.target.value)}/></td>{(['thickness','length','width','quantity'] as const).map(field=><td key={field} data-field={field==='quantity'?'Qty':field+' ('+unit+')'}>{field==='quantity'?<input type="number" min="1" step="1" aria-label={`${r.label} quantity`} value={Number.isFinite(r.quantity)?r.quantity:''} onChange={e=>editRow(group,r.id,'quantity',e.target.value===''?NaN:Number(e.target.value))}/>:<DimensionInput value={r[field]} unit={project.units} format={project.inchFormat} precision={project.fractionPrecision} label={`${r.label} ${field}`} onChange={mm=>editRow(group,r.id,field,mm)} onPending={dimensionPending}/>}</td>)}{!linear && <td data-field="Grain"><GrainButton value={r.grain} label={r.label} stock={group==='stock'} onChange={grain=>editRow(group,r.id,'grain',grain)}/></td>}<td><button className="icon-button danger" aria-label={`Delete ${r.label}`} onClick={()=>update({...project,[group]:project[group].filter(row=>row.id!==r.id)})}><Trash2 size={15}/></button></td></tr>)}</tbody></table></div><datalist id="materials">{[...new Set([...project.parts,...project.stock].map(r=>r.material))].map(m=><option key={m} value={m}/>)}</datalist>
    <div className="table-footer"><ShieldCheck size={15}/> Material and thickness must match. {linear ? 'Linear stock also matches width.' : 'Grained parts only fit stock with a matching grain direction.'}</div></section>;
  }

  function diagram(layout: Layout, index: number) {
    const sheetPrefs={...project.settings,...project.sheetSettings?.[layout.instance]};
    const sheetLabel=`Sheet ${index+1}`;
    const largestOffcut=[...layout.free].sort((a,b)=>b.w*b.h-a.w*a.h)[0];
    const fill = materialColor(project,layout.stock.material), ink = colorInk(fill);
    const stock = layout.stock, height = linear ? Math.max(stock.length/12,100) : stock.width;
    const sharedCuts=sharedCutMeasurements(layout,project.settings.trim,linear);
    const measurements=sharedCuts.map(c=>c.measurement);
    const radius=(printPreview?8:10)/(svgScales[layout.instance]??.45);
    const dimensionBounds:{x:number;y:number;w:number;h:number}[]=[];
    const measurementLabels=sharedCuts.map((c,i)=>{
      const m=measurements[i],dimension=`${fmt(m.distance)} ${unit}`;
      const fullSpan=Math.abs(c.from-project.settings.trim)<1e-5&&Math.abs(c.to-(c.axis==='x'?height:stock.length)+project.settings.trim)<1e-5;
      const visible=fullSpan||needsInteriorDimension(layout,c);
      // Full-sheet dimensions sit outside the stock. Interior dimensions run
      // from the local datum to the cut, near the blank's top or left edge.
      const offset=radius*2.3;
      let cx=c.axis==='x'?(m.blank.x+c.at)/2:fullSpan?-offset:c.from+radius*1.3;
      let cy=c.axis==='x'?(fullSpan?-offset:linear?offset:height-c.to+radius*1.3):height-(m.blank.y+c.at)/2;
      const w=c.axis==='x'?m.distance:radius*1.8,h=c.axis==='x'?radius*1.8:m.distance;
      for(let lane=0;fullSpan&&lane<6;lane++){
        const box={x:cx-w/2,y:cy-h/2,w,h};
        if(!dimensionBounds.some(r=>box.x<r.x+r.w&&box.x+w>r.x&&box.y<r.y+r.h&&box.y+h>r.y))break;
        if(c.axis==='x')cy+=fullSpan?-offset:offset;else cx+=fullSpan?-offset:offset;
      }
      if(visible)dimensionBounds.push({x:cx-w/2,y:cy-h/2,w,h});
      return {visible,cx,cy,radius,dimension,half:m.distance/2,gap:dimension.length*radius*.34+radius*.4};
    });
    const marginLeft=Math.max(3,...dimensionBounds.map(r=>-r.x+radius)),marginTop=Math.max(3,...dimensionBounds.map(r=>-r.y+radius));
    const activeOffcut=hoverOffcut??pinnedOffcut;
    const offcutIndex=layout.free.findIndex((_,i)=>activeOffcut===`${layout.instance}/offcut/${i}`);
    const inspected=layout.free[offcutIndex];
    const utilization = layout.placements.reduce((sum,r)=>sum+r.w*r.h,0)/(stock.length*(linear?1:stock.width))*100;
    return <article key={layout.instance} className={`layout-card ${zoomed === layout.instance ? 'expanded' : ''}`}><div className="layout-title"><div className="sheet-badge">{String(index+1).padStart(2,'0')}</div><div><h3>{stock.material}<span>{fmt(stock.thickness)} {unit}</span></h3><p>{fmt(stock.length)} {linear ? '' : `× ${fmt(stock.width)}`} {unit} <span>·</span> {layout.placements.length} pieces <span>·</span> {(100-utilization).toFixed(2)}% unused <span>·</span> {layout.cuts.length} cuts{largestOffcut && <> <span>·</span> Largest offcut: {fmt(largestOffcut.w)}{linear?'':` × ${fmt(largestOffcut.h)}`} {unit}</>}</p></div><button className="icon-button" aria-label={`Expand layout ${index+1}`} onClick={()=>setZoomed(zoomed===layout.instance?null:layout.instance)}><Maximize2 size={17}/></button></div>
    <div className="sheet-controls"><label>Cutting mode<select title="CNC uses the existing mixed-cut layout engine; no unrestricted nesting or CNC toolpaths. Guillotine starts with edge-to-edge cuts in the selected direction." aria-label={`${sheetLabel} cutting mode`} value={sheetPrefs.algorithm==='strip'?'strip':'auto'} onChange={e=>sheetSetting(layout.instance,'algorithm',e.target.value)}><option value="auto">CNC</option><option value="strip">Guillotine (edge to edge)</option></select></label>{sheetPrefs.algorithm==='strip'&&<label>Cut direction<select aria-label={`${sheetLabel} guillotine direction`} value={sheetPrefs.stripDirection??'horizontal'} onChange={e=>sheetSetting(layout.instance,'stripDirection',e.target.value)}><option value="mixed">Optimal (mixed directions)</option><option value="horizontal">Horizontal</option><option value="vertical">Vertical</option></select></label>}<label>Then favor<select aria-label={`${sheetLabel} priority`} value={sheetPrefs.objective} onChange={e=>sheetSetting(layout.instance,'objective',e.target.value)}><option value="alignment">Aligned parts + offcuts</option><option value="offcut">Larger offcuts</option><option value="cuts">Fewer cuts</option><option value="material">Fewer stock pieces</option></select></label><label>Offcut preference<select aria-label={`${sheetLabel} offcut preference`} value={sheetPrefs.minUsableOffcutWidth==null?'auto':sheetPrefs.minUsableOffcutWidth===0?'off':'custom'} onChange={e=>sheetSetting(layout.instance,'minUsableOffcutWidth',e.target.value==='auto'?null:e.target.value==='off'?0:Math.min(...layout.placements.map(r=>Math.min(r.w,r.h))))}><option value="auto">Automatic from parts</option><option value="custom">Custom width</option><option value="off">Off</option></select></label>{sheetPrefs.minUsableOffcutWidth!=null&&sheetPrefs.minUsableOffcutWidth>0&&<label>Minimum width ({unit})<DimensionInput value={sheetPrefs.minUsableOffcutWidth} unit={project.units} format={project.inchFormat} precision={project.fractionPrecision} label={`${sheetLabel} minimum offcut width`} onPending={dimensionPending} onChange={mm=>sheetSetting(layout.instance,'minUsableOffcutWidth',mm)}/></label>}<small>{busy?'Recalculating…':'Changes recalculate this sheet’s assigned parts.'}</small></div>
    <div className="print-only print-sheet-heading">{project.name} · Sheet {index+1} · {stock.material} · Kerf {fmt(project.settings.kerf)} {unit} · Trim {fmt(project.settings.trim)} {unit}{project.inchFormat==='fraction'&&project.units==='in'?` · Fractions rounded to 1/${project.fractionPrecision??64}″`:''}</div>
    <div className="diagram-wrap"><div className="dimension-top">{fmt(stock.length)} {unit}<ArrowLeftRight size={13}/></div><svg role="img" aria-label={`Cutting layout ${index+1}, ${stock.material}`} viewBox={`${-marginLeft} ${-marginTop} ${stock.length+marginLeft+3} ${height+marginTop+3}`} className="sheet-svg" data-sheet={layout.instance}>
      <defs><pattern id={`hatch-${index}`} width="20" height="20" patternUnits="userSpaceOnUse"><rect width="20" height="20" fill="var(--offcut-fill)"/><path d="M0 0H20" stroke="var(--offcut-hatch)" strokeWidth="1.5"/></pattern><marker id={`grain-arrow-${index}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill={ink}/></marker></defs>
      <rect width={stock.length} height={height} fill={`url(#hatch-${index})`} stroke="#111" strokeWidth="1" vectorEffect="non-scaling-stroke"/>
      {layout.free.map((r,i)=>{const key=`${layout.instance}/offcut/${i}`,label=`Offcut ${i+1}: ${fmt(r.w)}${linear?'':` × ${fmt(r.h)}`} ${unit}`;return <rect key={i} role="button" tabIndex={0} aria-label={`${label}, sheet ${index+1}`} className="offcut-region" data-active={activeOffcut===key} x={r.x} y={linear?0:height-r.y-r.h} width={r.w} height={linear?height:r.h} fill="transparent" onMouseEnter={()=>setHoverOffcut(key)} onMouseLeave={()=>setHoverOffcut(null)} onFocus={()=>setHoverOffcut(key)} onBlur={()=>setHoverOffcut(null)} onClick={()=>setPinnedOffcut(pinnedOffcut===key?null:key)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setPinnedOffcut(pinnedOffcut===key?null:key);}if(e.key==='Escape'){setPinnedOffcut(null);setHoverOffcut(null);}}}><title>{label}</title></rect>;})}
      {layout.placements.map(r=>{
        const partIndex = project.parts.findIndex(p=>p.id===r.part.id), ry=linear?0:height-r.y-r.h, rh=linear?height:r.h;
        const fs=Math.min(35, r.w/15, rh/6), active=selected?.instance===r.instance;
        const name=pieceName(r.part.label,partIndex);
        const grainSize=Math.min(80,rh-4,r.w/5);
        return <g key={r.instance}><g className="placed-part" role="button" tabIndex={0} aria-label={`Inspect ${r.part.label}, ${fmt(r.part.length)} by ${fmt(r.part.width)} ${unit}`} onClick={()=>setSelected(r)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSelected(r);}}}>
          <rect x={r.x} y={ry} width={r.w} height={rh} fill={fill} stroke={active?ink:'#111'} strokeWidth={active?3:1} vectorEffect="non-scaling-stroke"/>
          <rect x={r.x+r.w/2-fs*1.3} y={ry+rh/2-fs*1.65} width={fs*2.6} height={fs*.95} rx={fs*.14} fill="none" stroke={ink} strokeWidth="1" vectorEffect="non-scaling-stroke" pointerEvents="none"/>
          <text x={r.x+r.w/2} y={ry+rh/2-fs*.95} textAnchor="middle" fontSize={fs*.75} fontWeight="700" fill={ink} pointerEvents="none">{pieceId(partIndex)}</text>
          <text x={r.x+r.w/2} y={ry+rh/2+fs*.4} textAnchor="middle" fontSize={fs*.72} fontWeight="500" fill={ink} pointerEvents="none">{name.length>21?name.slice(0,19)+'…':name}</text>
          <text x={r.x+r.w/2} y={ry+rh/2+fs*1.6} textAnchor="middle" fontSize={fs*1.05} fontWeight="700" fill={ink} pointerEvents="none">{fmt(r.w)}{linear?'':` × ${fmt(r.h)}`}</text>
          <title>{r.part.label} · {fmt(r.part.length)} × {fmt(r.part.width)} {unit}{r.rotated?' · rotated':''}</title>
        </g>{!linear&&grainSize>0&&<g className="panel-grain-control" transform={`translate(${r.x+r.w-grainSize-2} ${ry+2}) scale(${grainSize/36})`}><foreignObject width="36" height="36"><GrainButton value={r.part.grain} label={`${r.part.label} in layout`} stock={false} onChange={grain=>editRow('parts',r.part.id,'grain',grain)}/></foreignObject></g>}</g>;
      })}
      {sharedCuts.map((c,i)=><line key={i} x1={c.axis==='x'?c.at:c.from} y1={linear?0:height-(c.axis==='y'?c.at:c.from)} x2={c.axis==='x'?c.at:c.to} y2={linear?height:height-(c.axis==='y'?c.at:c.to)} stroke="#111" strokeWidth="1.8" vectorEffect="non-scaling-stroke" pointerEvents="none"/>)}
      {sharedCuts.map((c,i)=>{const {visible,cx,cy,radius,dimension,half,gap}=measurementLabels[i],measurement=measurements[i],exact=`${Number(measurement.distance.toFixed(3))} mm`;return <g key={i}>{showCuts&&visible&&<g className="cut-measurement" transform={`translate(${cx} ${cy}) rotate(${c.axis==='x'?0:-90})`} aria-label={`Cut ${i+1}: ${exact} from current blank ${measurement.datum} edge`}>
        <path d={`M ${-half} 0 H ${-Math.min(gap,half)} M ${Math.min(gap,half)} 0 H ${half} M ${-half} ${-radius*.55} V ${radius*.55} M ${half} ${-radius*.55} V ${radius*.55}`} fill="none" stroke="#111" strokeWidth="1" vectorEffect="non-scaling-stroke"/>
        <text x="0" y="0" dominantBaseline="central" textAnchor="middle" fontSize={radius*1.12} fontWeight="700" fill="#111" stroke="white" strokeWidth="2" paintOrder="stroke" strokeLinejoin="round" vectorEffect="non-scaling-stroke">{dimension}</text>

        <title>{exact} from the {measurement.datum} edge of the current {Number(measurement.blank.w.toFixed(3))} × {Number(measurement.blank.h.toFixed(3))} mm blank. Blade kerf is on the right/top side of the cut.</title>
      </g>}</g>;})}
    </svg><div className="offcut-inspector" aria-live="polite">{inspected?<><strong>Offcut {offcutIndex+1}</strong><span>{fmt(inspected.w)}{linear?'':` × ${fmt(inspected.h)}`} {unit}</span><span>{stock.material} · {Number(stock.thickness.toFixed(3))} mm thick</span>{pinnedOffcut===activeOffcut&&<button className="text-button" onClick={()=>{setPinnedOffcut(null);setHoverOffcut(null);}}>Clear</button>}</>:<span>Hover or select an offcut to see its dimensions.</span>}</div><div className="diagram-caption"><span><i className="legend-part" style={{background:fill}}/>P01 = piece <i className="legend-offcut"/>Offcuts <i className="legend-cut"/>Cut labels = size from current blank edge</span><span><ArrowLeftRight size={14}/> {stock.grain==='none'?'Stock grain: none':`Stock grain: ${stock.grain}`} · origin: bottom-left</span></div></div>
    <p className="measurement-note">One label covers adjoining cut segments with the same reference edge and size. Cut labels measure from the current blank’s left edge for vertical cuts, or bottom edge for horizontal cuts. Keep the labeled size; blade kerf goes on the right/top side. Combined-panel cut sizes include the intervening kerfs.</p>
    </article>;
  }

  return <><style media={printPreview?'all':'print'}>{printStyles}</style>{printPreview&&<div className="print-preview-toolbar"><strong>Landscape print preview</strong><button onClick={()=>window.print()}>Print / Save PDF</button><button onClick={()=>setPrintPreview(false)}>Back to optimizer</button></div>}<header className="topbar"><div className="tool-title"><svg viewBox="0 0 32 32" width="35" height="35" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="3" y="5" width="26" height="22" rx="2"/><path d="M3 15h26M19 5v22M11 15v12"/></svg><div><h1>Cut optimizer</h1><small>Sheet goods and linear stock</small></div></div><div className={`save-status ${storageError?'warning':''}`}><span/>{storageError?'Unsaved edit':'Saved on this device'}</div><button className="text-button" onClick={()=>download(`${project.name || 'kerfpath'}.json`,JSON.stringify(project,null,2))}><ArrowDownToLine size={16}/>Export project</button><button className="text-button" onClick={()=>setModal('tools')}><Settings2 size={16}/>Tools</button><button className="icon-button theme-toggle" aria-label={theme==='dark'?'Switch to light mode':'Switch to dark mode'} title={theme==='dark'?'Light mode':'Dark mode'} onClick={toggleTheme}>{theme==='dark'?<Sun size={18}/>:<Moon size={18}/>}</button></header>
    <div className="app-shell">
    <aside className="sidebar"><div className="workspace-label">PROJECTS</div><label className="sr-only" htmlFor="project-picker">Saved project</label><select id="project-picker" value={projectId} onChange={e=>{const saved=readSaved().find(s=>s.id===e.target.value);if(saved){setLibrary(readSaved());setProjectId(saved.id);update(saved.project);}}}><option value={projectId}>{project.name}</option>{readSaved().filter(s=>s.id!==projectId).map(s=><option key={s.id} value={s.id}>{s.project.name}</option>)}</select>
    <nav aria-label="Workspace"><button aria-label="Cutting layouts" title="Cutting layouts" className={tab==='layout'?'active':''} onClick={()=>setTab('layout')}><Layers3 size={18}/>Cutting layouts<span className="nav-dot"/></button><button aria-label="Edit parts" title="Edit parts" className={tab==='parts'?'active':''} onClick={()=>setTab('parts')}><Pencil size={18}/>Edit parts<span className="nav-count">{total}</span></button><button aria-label="Stock & offcuts" title="Stock & offcuts" className={tab==='stock'?'active':''} onClick={()=>setTab('stock')}><Box size={18}/>Stock & offcuts</button></nav>
    <div className="sidebar-section"><div className="workspace-label">ACTIONS</div><button onClick={()=>load({...example,name:'Untitled project',parts:[],stock:[]})}><Plus size={17}/>New project</button><button onClick={()=>{setImportError('');setModal('import');}}><Upload size={17}/>Import cut list</button><button onClick={()=>setModal('integration')}><FileJson size={17}/>FreeCAD & AI tools</button></div>
    </aside>
    <main>
    <div className="main-content"><div className="page-heading"><div><input className="project-title" aria-label="Project name" value={project.name} maxLength={200} onChange={e=>update({...project,name:e.target.value})}/></div><button className="secondary jump-parts" onClick={()=>{
      setTab('parts');
      requestAnimationFrame(()=>document.querySelector('.row-editor')?.scrollIntoView({block:'start'}));
    }}><Pencil size={16}/>Edit parts</button><button className="primary" onClick={busy?cancel:()=>calculate()}>{busy?<LoaderCircle size={17} className="spin"/>:<Play size={17} fill="currentColor"/>}{busy?'Cancel optimization':'Optimize layout'}</button></div>
    <details className="mobile-project"><summary>Project files and imports</summary><div className="mobile-actions"><button className="secondary" onClick={()=>{setImportError('');setModal('import');}}><Upload size={15}/>Import</button><button className="secondary" onClick={()=>load({...example,name:'Untitled project',parts:[],stock:[]})}><Plus size={15}/>New</button><button className="secondary" onClick={()=>setModal('integration')}><FileJson size={15}/>AI tools</button><select aria-label="Saved projects on mobile" value={projectId} onChange={e=>{const saved=readSaved().find(s=>s.id===e.target.value);if(saved){setLibrary(readSaved());setProjectId(saved.id);update(saved.project);}}}><option value={projectId}>{project.name}</option>{readSaved().filter(s=>s.id!==projectId).map(s=><option key={s.id} value={s.id}>{s.project.name}</option>)}</select></div></details>
    {storageError && <div className="notice">{storageError}</div>}{error && <div className="error" role="alert">{error}</div>}
    <button className="secondary mobile-settings" aria-expanded={settingsOpen} aria-controls="cut-settings" onClick={()=>setSettingsOpen(!settingsOpen)}>
      <Settings2 size={16}/> Cutting settings <span>{linear?'Linear':'2D sheets'} · {unit}</span>
    </button>
    <section className="controls" id="cut-settings" aria-label="Cutting settings">
      <div className="control-group"><div className="control-group-title">Material & blade</div><div className="control-fields"><div className="mode-toggle" aria-label="Cutting mode"><button className={!linear?'chosen':''} onClick={()=>update({...project,mode:'sheet'})}><Layers3 size={15}/>2D sheets</button><button className={linear?'chosen':''} onClick={()=>update({...project,mode:'linear'})}><Ruler size={15}/>Linear</button></div><label>Units<select value={project.units==='in'&&project.inchFormat==='fraction'?'fraction':project.units} onChange={e=>setProject({...project,units:e.target.value==='mm'?'mm':'in',inchFormat:e.target.value==='fraction'?'fraction':'decimal'})}><option value="mm">Millimeters</option><option value="in">Inches — decimal</option><option value="fraction">Inches — fractions</option></select></label>{project.units==='in'&&project.inchFormat==='fraction'&&<label>Fraction precision<select aria-label="Fraction precision" value={project.fractionPrecision??64} onChange={e=>setProject({...project,fractionPrecision:Number(e.target.value) as Project['fractionPrecision']})}>{[2,4,8,16,32,64].map(n=><option key={n} value={n}>1/{n}″</option>)}</select></label>}<label>Saw / blade<select aria-label="Saw or blade profile" value={profiles.some(p=>p.id===activeBlade&&p.kerf===project.settings.kerf)?activeBlade:''} onChange={e=>{const p=profiles.find(p=>p.id===e.target.value);if(p)applyBlade(p);else update({...project,settings:{...project.settings,bladeProfileId:undefined}});}}><option value="">Custom kerf</option>{profiles.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Blade kerf <span className="number-unit"><DimensionInput value={project.settings.kerf} unit={project.units} format={project.inchFormat} precision={project.fractionPrecision} label="Blade kerf" onPending={dimensionPending} onChange={mm=>{setActiveBlade('');setting('kerf',mm);}}/>{unit}</span></label><label>Edge trim <span className="number-unit"><DimensionInput value={project.settings.trim} unit={project.units} format={project.inchFormat} precision={project.fractionPrecision} label="Edge trim" onPending={dimensionPending} onChange={mm=>{setting('trim',mm);}}/>{unit}</span></label></div></div>
      <div className="control-group"><div className="control-group-title">Layout preferences</div><div className="control-fields"><label>Cutting mode<select title="CNC uses the existing mixed-cut layout engine; no unrestricted nesting or CNC toolpaths. Guillotine starts with edge-to-edge cuts in the selected direction." disabled={linear} value={project.settings.algorithm==='strip'?'strip':'auto'} onChange={e=>setting('algorithm',e.target.value)}><option value="auto">CNC</option><option value="strip">Guillotine (edge to edge)</option></select></label>{!linear&&project.settings.algorithm==='strip'&&<label>Cut direction<select aria-label="Guillotine cut direction" value={project.settings.stripDirection??'horizontal'} onChange={e=>setting('stripDirection',e.target.value)}><option value="mixed">Optimal (mixed directions)</option><option value="horizontal">Horizontal</option><option value="vertical">Vertical</option></select></label>}<label>Then favor<select value={project.settings.objective} onChange={e=>setting('objective',e.target.value)}><option value="alignment">Aligned parts + offcuts</option><option value="offcut">Larger offcuts</option><option value="cuts">Fewer cuts</option><option value="material">Fewer stock pieces</option></select></label>{!linear&&<><label title="Automatic checks which job parts fit each offcut, including both dimensions, grain and kerf. Smaller offcuts are still allowed.">Offcut width preference<select aria-label="Offcut width preference" value={project.settings.minUsableOffcutWidth===undefined?'auto':project.settings.minUsableOffcutWidth===0?'off':'custom'} onChange={e=>setting('minUsableOffcutWidth',e.target.value==='auto'?undefined:e.target.value==='off'?0:Math.min(...project.parts.map(p=>Math.min(p.length,p.width))))}><option value="auto">Automatic from parts</option><option value="custom">Custom width</option><option value="off">Off</option></select></label>{project.settings.minUsableOffcutWidth!==undefined&&project.settings.minUsableOffcutWidth>0&&<label>Minimum usable offcut width<span className="number-unit"><DimensionInput value={project.settings.minUsableOffcutWidth} unit={project.units} format={project.inchFormat} precision={project.fractionPrecision} label="Minimum usable offcut width" onPending={dimensionPending} onChange={mm=>setting('minUsableOffcutWidth',mm)}/>{unit}</span></label>}<span className="sr-only">Automatic checks actual part fit. Custom sets a width preference; Off disables the reuse penalty.</span></>}</div></div>
    </section>
    <div className="plan-summary" aria-label="Plan summary"><span><strong>{total}</strong> parts</span><span><strong>{project.stock.reduce((sum,r)=>sum+r.quantity,0)}</strong> stock pieces available</span>{result && <><span><strong>{result.layouts.length}</strong> {linear?'lengths':'sheets'} used</span><span><strong>{(100-result.utilization).toFixed(2)}%</strong> unused</span><span><strong>{result.cutCount}</strong> cuts</span><span title="Adjacent parts with a full matching edge and only blade kerf between them"><strong>{result.alignedEdges ?? 0}</strong> aligned edges</span><span className={result.unplaced.length?'unplaced':''}><strong>{result.unplaced.length}</strong> unplaced</span></>}</div>
    <div className="content-toolbar"><div className="tabs" role="tablist" aria-label="Project views">
      {(['parts','stock','layout'] as const).map(t=>{
        const Icon = t==='parts' ? Pencil : t==='stock' ? Box : Layers3;
        const label = t==='parts' ? 'Edit parts' : t==='stock' ? 'Stock & offcuts' : 'Cutting layouts';
        return <button key={t} role="tab" aria-selected={tab===t} onClick={()=>setTab(t)}>
          <Icon size={17} aria-hidden="true"/>{label}
        </button>;
      })}
    </div><div className="toolbar-actions">{tab==='layout'?<><label className="checkbox"><input type="checkbox" checked={showCuts} onChange={e=>setShowCuts(e.target.checked)}/>Cut measurements</label><button className="secondary" aria-label="Print or save PDF" disabled={!result||busy||!!error||previousPreferences.current!==preferencesKey} onClick={()=>setPrintPreview(true)}><Printer size={17}/>Print / Save PDF</button></>:<button className="text-button" onClick={()=>download('kerfpath.csv',exportCsv(project),'text/csv')}><ArrowDownToLine size={16}/>Export CSV</button>}</div></div>
    <details className="material-colors"><summary>Material colors <span>{new Set([...project.stock,...project.parts].map(r=>materialKey(r.material))).size}</span></summary><div className="material-color-list">{[...new Map([...project.stock,...project.parts].map(r=>[materialKey(r.material),r.material])).entries()].map(([key,name])=><label key={key}><input type="color" aria-label={`${name} color`} value={materialColor(project,name)} onInput={e=>{const color=e.currentTarget.value;setProject(p=>({...p,materialColors:{...Object.fromEntries(Object.entries(p.materialColors??{}).filter(([k])=>materialKey(k)!==key)),[key]:color}}));}}/><span>{name}</span></label>)}</div><p>Colors apply to every part of the same material and are saved in the project JSON.</p></details>
    {tab==='parts'?table('parts'):tab==='stock'?table('stock'):result?<>
      {result.unplaced.length>0 && <div className="error" role="alert"><strong>{result.unplaced.length} parts need more stock.</strong> {result.unplaced.map(p=>p.label).join(', ')}. Check dimensions, material, thickness, quantity, and grain.</div>}
      <div className="result-meta"><span><Check size={15}/> {result.algorithm} · {project.settings.algorithm==='auto'?'Compared candidates':'Heuristic layout'} · {project.settings.algorithm==='strip'?(project.settings.stripDirection==='mixed'?'Edge-to-edge cuts in either direction':'Edge-to-edge cuts first, then crosscuts and size trims'):'Cuts span the current piece'}</span><button className="text-button" disabled={busy||!!error} onClick={exportOffcuts}><ArrowUpRight size={15}/>Export offcut stock</button></div>
      {plans.length>1&&<div className="table-card alternative-plans"><details><summary>Compare layouts <span className="comparison-count">{plans.length} options</span><span className="comparison-selected">{choice===0?'Recommended selected':`Alternative ${choice} selected`}</span></summary><div className="table-scroll"><table><thead><tr><th>Layout</th><th>Cuts</th><th>Aligned edges</th><th>Setup changes*</th><th>Direction changes</th><th>Cut length ({unit})</th><th>Reusable area ({unit}²)</th></tr></thead><tbody>{plans.map((plan,i)=><tr key={i} data-selected={choice===i} onClick={()=>{setChoice(i);setSelected(null);setZoomed(null);}}><td><label><input type="radio" name="layout-choice" checked={choice===i} onChange={()=>{setChoice(i);setSelected(null);setZoomed(null);}}/> {i===0?'Recommended':`Alternative ${i}`}</label></td><td>{plan.cutCount}</td><td>{plan.alignedEdges}</td><td>{plan.metrics?.setupChanges}</td><td>{plan.metrics?.directionChanges}</td><td>{fmt(plan.metrics?.cutLength??0)}</td><td>{Math.round((plan.metrics?.usableArea??0)/factor**2).toLocaleString()}</td></tr>)}</tbody></table></div><p>*Estimated changes in cut direction or measured distance in the listed sequence; not measured saw time. Reusable means a job part fits, or the custom size preference is met.</p></details></div>}
      {selected && <div className="selection-bar"><strong>{selected.part.label}</strong><span>{fmt(selected.part.length)} × {fmt(selected.part.width)} × {fmt(selected.part.thickness)} {unit}</span><span>{selected.rotated?'Rotated 90°':'Original orientation'}</span><button className="secondary" onClick={()=>editPart(selected.part.id)}><Pencil size={15}/>Edit part</button><button className="icon-button" aria-label="Clear part selection" onClick={()=>setSelected(null)}><X size={16}/></button></div>}
      {error&&<div className="error" role="status">Previous layout shown below. It does not reflect the selected settings. Change the settings to recalculate.</div>}<div className="layouts">{result.layouts.map(diagram)}</div><section className="print-only combined-parts"><h2>{project.name} · Combined parts list</h2><p>Dimensions in {unit}{project.units==='in'&&project.inchFormat==='fraction'?` · Rounded to 1/${project.fractionPrecision??64}″`:''} · Thickness shown in measured millimeters</p><table><thead><tr><th>Piece</th><th>Part</th><th>Material</th><th>Thickness (mm)</th><th>Length ({unit})</th><th>Width ({unit})</th><th>Qty</th><th>Sheet</th></tr></thead><tbody>{project.parts.map((p,i)=><tr key={p.id}><td>{pieceId(i)}</td><td>{pieceName(p.label,i)}</td><td>{p.material}</td><td>{Number(p.thickness.toFixed(3))}</td><td>{fmt(p.length)}</td><td>{fmt(p.width)}</td><td>{p.quantity}</td><td>{result.layouts.flatMap((l,j)=>l.placements.some(r=>r.part.id===p.id)?[j+1]:[]).join(', ')||'Unplaced'}</td></tr>)}</tbody></table></section><div className="result-note"><Leaf size={17}/><p>Hatching = unused stock. Offcuts can be exported. Layouts are heuristic; a better arrangement may exist.</p></div>
    </>:<section className="empty-state"><h2>No layout calculated</h2><p>Review the parts and stock before optimizing.</p><button className="primary" onClick={()=>calculate()} disabled={busy}><Play size={16}/>Optimize {total} pieces</button><div className="example-links">Examples: <button onClick={()=>load(example)}>Sample cabinet</button><span>·</span><button onClick={()=>load(linearExample)}>Linear frame</button></div></section>}
</div></main>
    {modal && <div className="modal-backdrop" onClick={()=>setModal(null)}><section className="modal" role="dialog" aria-modal="true" aria-label={modal==='import'?'Import project':modal==='tools'?'Saws and blades':'FreeCAD and AI integration'} onClick={e=>e.stopPropagation()} onKeyDown={e=>{if(e.key==='Escape')setModal(null);}}><button className="icon-button modal-close" aria-label="Close dialog" onClick={()=>setModal(null)}><X size={20}/></button>{modal==='tools'?<SawProfiles profiles={profiles} onSave={next=>{saveProfiles(next);setProfiles(next);}} onApply={applyBlade} kerf={project.settings.kerf} units={project.units}/>:modal==='import'?<><div className="modal-icon"><Upload size={24}/></div><h2>Import project</h2><p>Import a kerfpath JSON project or CSV. JSON includes settings; CSV dimensions are always millimeters.</p><button className="upload-zone" onClick={()=>fileInput.current?.click()}><FolderOpen size={24}/><strong>Choose a JSON or CSV file</strong><span>JSON or CSV · maximum 2 MB</span></button><input ref={fileInput} type="file" accept=".json,.csv" hidden onChange={async e=>{const f=e.target.files?.[0];if(f){if(f.size>2e6){setImportError('File exceeds 2 MB.');return;}importText(await f.text());}e.target.value='';}}/><label className="paste-label">Or paste JSON / CSV<textarea autoFocus value={paste} onChange={e=>setPaste(e.target.value)} placeholder={'kind,label,material,thickness,length,width,quantity,grain\npart,Side,Birch,19.05,600,450,2,length'}/></label><small>CSV columns: kind, label, material, thickness, length, width, quantity, grain. kind = part or stock; grain = none, length, or width. Parts-only CSV keeps your current stock.</small>{importError&&<div className="error" role="alert">{importError}</div>}<button className="primary modal-action" disabled={!paste.trim()} onClick={()=>importText(paste)}>Import as a new project<ArrowUpRight size={17}/></button></>:<><div className="modal-icon"><FileJson size={25}/></div><h2>FreeCAD and automation</h2><p>Export rectangular boards from FreeCAD as a kerfpath JSON project.</p><ol className="integration-steps"><li><strong>Export from FreeCAD</strong><p>Run <code>tooling/freecad_export.py</code> through the FreeCAD MCP bridge. The exporter reads board dimensions from the live model.</p></li><li><strong>Import here</strong><p>Choose the exported JSON file, inspect grain and stock, then optimize.</p></li><li><strong>Automate with your AI</strong><p>The included <code>tooling/SKILL.md</code> describes export, validation, and the local optimizer CLI. Both paths use the same engine.</p></li></ol><div className="notice">This static app has no API endpoint or API key. Cloud accounts and an optional authenticated saving bridge are planned separately.</div><button className="secondary" onClick={()=>download('kerfpath-example.json',JSON.stringify(example,null,2))}><ArrowDownToLine size={16}/>Download example JSON</button></>}</section></div>}
  </div></>;
}

import { useEffect, useState } from 'react';
import { displayDimension, parseDimension } from './units';

export default function DimensionInput({value,unit,label,onChange,onPending,format='decimal',precision=64}: {
  value:number; unit:'mm'|'in'; label:string; onChange:(mm:number)=>void;
  onPending?:(label:string,pending:boolean)=>void;
  format?:'decimal'|'fraction'; precision?:number;
}) {
  const [draft,setDraft]=useState(displayDimension(value,unit,format,precision));
  const [error,setError]=useState('');
  const [dirty,setDirty]=useState(false);
  useEffect(()=>{setDraft(displayDimension(value,unit,format,precision));setDirty(false);setError('');onPending?.(label,false);},[value,unit,format,precision]);
  useEffect(()=>()=>onPending?.(label,false),[label]);
  function commit() {
    if(!dirty) return;
    try { const mm=parseDimension(draft,unit);setError('');setDirty(false);setDraft(displayDimension(mm,unit,format,precision));onPending?.(label,false);onChange(mm); }
    catch(e) {setError((e as Error).message);onPending?.(label,true);}
  }
  return <input type="text" aria-label={label} aria-invalid={!!error} title={error || 'Accepts mm, cm, m, in, and fractions. Example: 23 1/2"'} value={draft} onChange={e=>{setDraft(e.target.value);setDirty(true);setError('');onPending?.(label,true);}} onBlur={commit} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();commit();}if(e.key==='Escape'){setDraft(displayDimension(value,unit,format,precision));setDirty(false);setError('');onPending?.(label,false);}}}/>;
}

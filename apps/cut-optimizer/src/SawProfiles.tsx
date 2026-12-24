import { useRef, useState } from 'react';
import { ArrowDownToLine, Plus, Trash2, Upload } from 'lucide-react';
import { download } from './io';
import { parseDimension } from './units';

export type BladeProfile = { id: string; name: string; kerf: number };
const KEY = 'cutcraft.blades.v1';
export function validateProfiles(value: unknown): BladeProfile[] {
  if (!Array.isArray(value) || value.length > 100) throw Error('A library can contain up to 100 profiles.');
  const ids = new Set<string>();
  for (const p of value) {
    if (!p || typeof p.id !== 'string' || !p.id || ids.has(p.id) || typeof p.name !== 'string' || !p.name.trim() || p.name.length > 100 || !Number.isFinite(p.kerf) || p.kerf <= 0 || p.kerf > 50) throw Error('Each profile needs a unique ID, a name, and a kerf greater than 0 and at most 50 mm.');
    ids.add(p.id);
  }
  return value.map(p => ({ id:p.id, name:p.name.trim(), kerf:p.kerf }));
}
export function readProfiles(): BladeProfile[] {
  try { return validateProfiles(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { return []; }
}
export function saveProfiles(profiles: BladeProfile[]) {
  localStorage.setItem(KEY, JSON.stringify(validateProfiles(profiles)));
}

export default function SawProfiles({ profiles, onSave, onApply, kerf, units }: {
  profiles: BladeProfile[]; onSave: (p: BladeProfile[]) => void; onApply: (p: BladeProfile) => void; kerf: number; units: 'mm' | 'in';
}) {
  const [name,setName] = useState('');
  const factor = units === 'in' ? 25.4 : 1;
  const [width,setWidth] = useState(String(Number((kerf/factor).toFixed(5))));
  const [editing,setEditing] = useState<string|null>(null);
  const [error,setError] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const commit = (next: BladeProfile[]) => { try { onSave(validateProfiles(next)); setError(''); return true; } catch(e) { setError((e as Error).message); return false; } };
  const add = () => {
    let parsed:number;
    try {parsed=parseDimension(width,units);}catch(e){setError((e as Error).message);return;}
    const p = {id:editing || crypto.randomUUID(),name:name.trim(),kerf:parsed};
    const next = editing ? profiles.map(b=>b.id===editing?p:b) : [...profiles,p];
    if(commit(next)) {setName('');setEditing(null);}
  };
  const importFile = async (f: File) => {
    try {
      if(f.size>200000) throw Error('Profile file must be smaller than 200 KB.');
      const data=JSON.parse(await f.text());
      if(data.version!==1 || data.type!=='cutcraft-tool-library') throw Error('Choose a kerfpath tool-library JSON file.');
      const incoming=validateProfiles(data.profiles);
      // Preserve existing profiles; exact duplicates are skipped and ID conflicts receive new IDs.
      const merged=[...profiles];
      for(const p of incoming) {
        if(merged.some(b=>b.name===p.name&&b.kerf===p.kerf)) continue;
        merged.push({...p,id:merged.some(b=>b.id===p.id)?crypto.randomUUID():p.id});
      }
      commit(merged);
    } catch(e) { setError((e as Error).message); }
  };
  return <><h2>Saws & blades</h2><p>Save a profile for each saw and blade combination. Kerf is the width removed by the blade.</p>
    <div className="profile-actions"><button className="secondary" onClick={()=>file.current?.click()}><Upload size={15}/>Import profiles</button><button className="secondary" disabled={!profiles.length} onClick={()=>download('kerfpath-tools.json',JSON.stringify({version:1,type:'cutcraft-tool-library',profiles},null,2))}><ArrowDownToLine size={15}/>Export profiles</button><input hidden ref={file} type="file" accept=".json" onChange={async e=>{const f=e.target.files?.[0];if(f)await importFile(f);e.target.value='';}}/></div>
    <div className="profile-list">{profiles.length ? profiles.map(p=><div className="profile-row" key={p.id}><div><strong>{p.name}</strong><span>{Number((p.kerf/factor).toFixed(5))} {units} kerf</span></div><button className="text-button" onClick={()=>onApply(p)}>Use</button><button className="text-button" onClick={()=>{setEditing(p.id);setName(p.name);setWidth(String(Number((p.kerf/factor).toFixed(5))));}}>Edit</button><button className="icon-button danger" aria-label={`Delete profile ${p.name}`} onClick={()=>commit(profiles.filter(b=>b.id!==p.id))}><Trash2 size={15}/></button></div>):<p className="profile-empty">No saved profiles.</p>}</div>
    <form className="profile-form" onSubmit={e=>{e.preventDefault();add();}}><h3>{editing?'Edit profile':'Add profile'}</h3><label>Saw / blade name<input required maxLength={100} placeholder="Milwaukee track saw / thin-kerf blade" value={name} onChange={e=>setName(e.target.value)}/></label><label>Kerf ({units})<input required type="text" title="Accepts explicit units, for example 1.6 mm or 1/16 in" value={width} onChange={e=>setWidth(e.target.value)}/></label><div className="profile-actions"><button className="primary" type="submit"><Plus size={15}/>{editing?'Save changes':'Save profile'}</button>{editing&&<button type="button" className="secondary" onClick={()=>{setEditing(null);setName('');}}>Cancel edit</button>}</div></form>
    {error&&<div className="error" role="alert">{error}</div>}<p className="profile-note">Profiles are saved in this browser. Project exports retain their kerf; export profiles separately to transfer the library. Editing a profile does not change existing projects until you select it again.</p>
  </>;
}

import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import catalog from '../catalog.json'
import { applySetting, changeDefaults, defaultsFor, different, settings } from '../defaults'
import type { Label, Setting } from '../types'
import { useDialog } from '../useDialog'

const names = {target:'Bin system',font:'Font',surface:'Surface',text_color:'Text color',backward_compatible:'Grooves'}
const options = {
  target: {gridfinity:'Gridfinity',hf:'HF'},
  font: Object.fromEntries(catalog.fonts.map(f=>[f,f])),
  surface: {flush:'Flush',emboss:'Embossed',deboss:'Recessed'},
}

export function LabelGrid({ labels, drafts = [], close, save }: {
  labels:Label[], drafts?:Label[], close:()=>void, save:(rows:Label[])=>void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [rows, setRows] = useState([...labels, ...drafts])
  const [defaults, setDefaults] = useState(api.defaults)
  const originalDefaults = useRef(defaults)
  const [error,setError] = useState('')
  useDialog(ref,close)
  useEffect(() => {
    if (drafts.length) ref.current?.querySelector<HTMLInputElement>(`[aria-label="Row ${labels.length+1} text1"]`)?.focus()
  }, [])
  function replace(row:Label) {
    setRows(prev => prev.map(l => l.id === row.id ? row : l))
  }
  function control(k:Setting, row?:Label, index = 0) {
    const values = row ? defaultsFor(row) : defaults
    const name = (row ? 'Row ' + (index+1) : 'Default') + ' ' + names[k]
    function change(v:string|boolean) {
      const next = {...values,[k]:v}
      if (row) replace(applySetting(row,next,k))
      else {
        setRows(changeDefaults(rows,defaults,next,k))
        setDefaults(next)
      }
    }
    if (row?.target==='case' && (k==='target'||k==='backward_compatible')) return k==='target'?'Case':'—'
    if (k==='backward_compatible') return row && row.width_u!==1 ? '—' :
      <input type="checkbox" aria-label={name} checked={values[k]} onChange={e=>change(e.target.checked)}/>
    if (k==='text_color') return <input type="color" aria-label={name} value={values[k]} onChange={e=>change(e.target.value)}/>
    const mixed = row && k==='font' && row.text1.font!==row.text2.font
    return <select aria-label={name} value={mixed?'':values[k]} onChange={e=>change(e.target.value)}>
      {mixed && <option value="" disabled>Mixed fonts</option>}
      {Object.entries(options[k]).map(([v,title])=><option key={v} value={v}>{title}</option>)}
    </select>
  }
  return <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-6">
    <div ref={ref} role="dialog" aria-modal="true" aria-label="Quick edit and defaults"
      className="label-grid flex max-h-full w-full max-w-[98rem] flex-col rounded-xl border border-slate-700 bg-slate-900 p-3 shadow-xl sm:p-5">
      <h2 className="text-lg font-semibold">Quick edit &amp; defaults</h2>
      <p className="my-2 text-sm text-slate-400">Defaults apply to new labels and matching cells. Highlighted cells have overrides. Use ↶ to reset one.</p>
      {drafts.length > 0 && <p className="mb-2 text-sm font-semibold">{drafts.length} new labels for your bin are at the end. Enter their text, then save. Cancel discards them.</p>}
      <div className="min-h-0 overflow-auto">
        <fieldset className="flex flex-wrap items-center gap-3 rounded-lg bg-slate-800 p-3">
          <legend className="font-semibold">Library defaults</legend>
          {settings.map(k=><label key={k}>{names[k]}{control(k)}</label>)}
        </fieldset>
        <div className="mt-3 max-h-[51dvh] overflow-auto rounded-lg border border-slate-700">
          <table onKeyDown={e=>{
            if(e.key!=='Enter' || !(e.target instanceof HTMLInputElement)) return
            const cell = e.target.closest('td')!
            const row = cell.parentElement!
            const dest = e.shiftKey ? row.previousElementSibling : row.nextElementSibling
            const input = dest?.children[cell.cellIndex].querySelector('input')
            input?.focus()
            input?.select()
          }}>
            <thead><tr>{['Name','Text 1','Text 2','Qty','Width (U)',...settings.map(k=>names[k])].map(h=><th key={h}>{h}</th>)}</tr></thead>
            <tbody>{rows.map((row,i)=>{
              const prefix = 'Row '+(i+1)+' '
              return <tr key={row.id}>
                <td><input aria-label={prefix+'name'} value={row.name} onChange={e=>replace({...row,name:e.target.value})}/></td>
                {(['text1','text2'] as const).map(k=><td key={k}>
                  <input aria-label={prefix+k} maxLength={200} value={row[k].text}
                    onChange={e=>replace({...row,[k]:{...row[k],text:e.target.value}})}/>
                </td>)}
                <td><input type="number" aria-label={prefix+'quantity'} min="1" max="50" value={row.qty || ''}
                  onChange={e=>replace({...row,qty:Number(e.target.value)})}/></td>
                <td>{row.target==="case" ? row.nameplate!.width+" mm" : <input type="number" aria-label={prefix+'width'} min={row.target==='hf'?0.5:1} max="8"
                  step={row.target==='hf'?0.1:1} value={row.width_u || ''}
                  onChange={e=>replace({...row,width_u:Number(e.target.value)})}/>}</td>
                {settings.map(k=>{
                  const custom = !(row.target==='case' && (k==='target'||k==='backward_compatible')) && different(row,defaults,k)
                  return <td key={k} data-custom={custom || undefined}><div className="flex items-center gap-1">
                    {control(k,row,i)}
                    {custom && <button title="Use library default" aria-label={prefix+'reset '+names[k]}
                      onClick={()=>replace(applySetting(row,defaults,k))}>↶</button>}
                  </div></td>
                })}
              </tr>
            })}</tbody>
          </table>
        </div>
      </div>
      <footer className="mt-3 flex flex-wrap items-center justify-end gap-3">
        {error && <span role="alert" className="text-red-400">{error}</span>}
        <button onClick={close}>Cancel</button>
        <button className="rounded-lg bg-emerald-600 px-4 py-2 font-semibold text-white" onClick={()=>{
          try { save(api.saveGrid(rows,defaults,labels,originalDefaults.current)) } catch(e) { setError((e as Error).message) }
        }}>Save changes</button>
      </footer>
    </div>
  </div>
}

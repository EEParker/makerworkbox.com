import { BinTarget } from './BinTarget'
import { useRef, useState } from 'react'
import { useDialog } from '../useDialog'
import { TextBlockFields } from './Editor'
import { FastenerPicker, HardwarePicker } from './IconPicker'
import { FitWarning } from './FitWarning'
import { TagInput } from './TagInput'
import { Preview } from './Preview'
import type { Label, Meta } from '../types'
import { emptyLabel, labelTitle } from '../types'

const field = 'w-full rounded-md border border-slate-700 bg-slate-800 px-2 py-1.5 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none'
const cap = 'block text-[11px] font-medium uppercase tracking-wide text-slate-400'

/**
 * One dialog for creating AND editing a label. It replaced the permanent side panel: a
 * single editing surface means one place to keep correct, and nothing that can be pushed
 * off-screen at an awkward viewport — which is how the editor became unreachable twice.
 */
export function LabelDialog({ mode, submitLabel, initial, meta, knownTags = [], onCancel, onSubmit, onDelete }: {
  mode: 'create' | 'edit'
  submitLabel?: string
  initial?: Label
  meta: Meta | null
  knownTags?: string[]
  onCancel: () => void
  onSubmit: (label: Label) => Promise<void> | void
  onDelete?: (label: Label) => Promise<void> | void
}) {
  const [label, setLabel] = useState<Label>(() =>
    initial ? structuredClone(initial) : { ...emptyLabel(), name: '' })
  const dialogRef = useRef<HTMLDivElement>(null)
  useDialog(dialogRef, onCancel)
  const [error,setError]=useState('')
  const [busy, setBusy] = useState(false)
  const [advanced, setAdvanced] = useState(false)

  const set = <K extends keyof Label>(k: K, v: Label[K]) => setLabel((l) => ({ ...l, [k]: v }))
  const dirty = !initial || JSON.stringify(label) !== JSON.stringify(initial)


  const submit = async () => {
    setBusy(true)
    try {
      await onSubmit({
        ...label,
        name: label.name.trim() || label.text1.text.trim() || 'Untitled label',
      })
    } catch(e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/80 p-4"
         role="dialog" aria-modal="true" aria-label={mode === 'create' ? 'New label' : 'Edit label'}
         onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel() }}>
      <div ref={dialogRef} className="my-auto w-full max-w-4xl rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        <header className="flex items-center justify-between border-b border-slate-800 px-5 py-3">
          <h2 className="text-base font-semibold text-slate-100">
            {mode === 'create' ? 'New label' : `Edit · ${labelTitle(label)}`}
          </h2>
          <button className="text-slate-400 hover:text-slate-100" onClick={onCancel} aria-label="Close">✕</button>
        </header>

        <div className="grid gap-5 p-5 md:grid-cols-[1fr_18rem]">
          <div className="space-y-5">
            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-200">1 · What does it say?</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <label className={cap} htmlFor="nl-t1">Text</label>
                  <input id="nl-t1" data-initial-focus="true" className={field} placeholder="M3 x 12"
                         value={label.text1.text}
                         onChange={(e) => set('text1', { ...label.text1, text: e.target.value })} />
                </div>
                <div>
                  <label className={cap} htmlFor="nl-t2">Second text (optional)</label>
                  <input id="nl-t2" className={field} placeholder="right-aligned"
                         value={label.text2.text}
                         onChange={(e) => set('text2', { ...label.text2, text: e.target.value })} />
                </div>
              </div>
              <BinTarget label={label} onChange={setLabel} />
              <div className="grid gap-2 sm:grid-cols-3">
                {label.target !== "case" && <div>
                  <label className={cap} htmlFor="nl-w">Label width (U)</label>
                  <input id="nl-w" className={field} type="number" step={label.target === 'hf' ? 0.1 : 1} min={label.target === 'hf' ? 0.5 : 1} max="8"
                         value={label.width_u}
                         onChange={(e) => set('width_u', Number(e.target.value))} />
                </div>}
                <div>
                  <label className={cap} htmlFor="nl-qty">Qty on plate</label>
                  <input id="nl-qty" className={field} type="number" min="1" max="50"
                         value={label.qty}
                         onChange={(e) => set('qty', Math.max(1, Number(e.target.value)))} />
                </div>
                <div>
                  <label className={cap} htmlFor="nl-name">Library name (optional)</label>
                  <input id="nl-name" className={field} placeholder="defaults to the text"
                         value={label.name} onChange={(e) => set('name', e.target.value)} />
                </div>
              </div>

              <label className={cap} htmlFor="label-font">Font for both lines</label>
              <select id="label-font" className={field}
                value={label.text1.font === label.text2.font ? label.text1.font : ''}
                onChange={e => setLabel({...label, text1:{...label.text1,font:e.target.value}, text2:{...label.text2,font:e.target.value}})}>
                <option disabled value="">Mixed fonts</option>
                {meta?.fonts.map(font => <option key={font}>{font}</option>)}
              </select>
              <button type="button" onClick={() => setAdvanced((a) => !a)}
                      className="text-xs text-emerald-400 hover:text-emerald-300">
                {advanced ? '− Hide' : '+ Show'} text options (font, alignment, size, nudge)
              </button>
              {advanced && (
                <div className="grid gap-3 rounded-lg border border-slate-800 bg-slate-950/40 p-3 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 text-xs font-semibold text-slate-300">Text 1</div>
                    <TextBlockFields value={label.text1} meta={meta} prefix="t1"
                                     onChange={(v: Label['text1']) => set('text1', v)} />
                  </div>
                  <div>
                    <div className="mb-1 text-xs font-semibold text-slate-300">Text 2</div>
                    <TextBlockFields value={label.text2} meta={meta} prefix="t2"
                                     onChange={(v: Label['text2']) => set('text2', v)} />
                  </div>
                </div>
              )}
            </section>

            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-200">2 · Pick an icon</h3>
              <FastenerPicker value={label.fastener} meta={meta}
                              onChange={(v) => set('fastener', v)} />
              <div className="border-t border-slate-800 pt-3">
                <HardwarePicker value={label.hardware} options={meta?.hardware ?? ['none']}
                                onChange={(v) => set('hardware', v)} />
              </div>
            </section>
          </div>

          <aside className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-200">Preview</h3>
            <div className="h-56"><Preview label={label} /></div>
            <FitWarning label={label} onApply={(patch) => setLabel((l) => ({ ...l, ...patch }))} />
            <div className="space-y-2">
              <div>
                <label className={cap} htmlFor="nl-surface">Surface</label>
                <select id="nl-surface" className={field} value={label.surface}
                        onChange={(e) => set('surface', e.target.value as Label['surface'])}>
                  <option value="emboss">Embossed</option>
                  <option value="deboss">Recessed</option>
                  <option value="flush">Flush</option>
                </select>
              </div>
              <div>
                <label className={cap} htmlFor="nl-color">Text colour</label>
                <div className="flex gap-2">
                  <input id="nl-color" type="color"
                         className="h-[34px] w-12 rounded-md border border-slate-700 bg-slate-800"
                         value={label.text_color}
                         onChange={(e) => set('text_color', e.target.value)} />
                  <input className={field} value={label.text_color}
                         onChange={(e) => set('text_color', e.target.value)} />
                </div>
              </div>
              <div>
                <label className={cap} htmlFor="tag-input">Tags</label>
                <TagInput value={label.tags} suggestions={knownTags}
                          onChange={(t) => set('tags', t)} />
              </div>
            </div>
          </aside>
        </div>

        {error && <p role="alert" className="mx-5 text-red-300">{error}</p>}
        <footer className="flex items-center justify-between gap-3 border-t border-slate-800 px-5 py-3">
          {mode === 'edit' && onDelete ? (
            <button className="rounded-md border border-red-900/60 px-3 py-1.5 text-sm text-red-400 hover:border-red-500 hover:text-red-300"
                    onClick={() => onDelete(label)}>Delete</button>
          ) : (
            <p className="text-xs text-slate-500">Everything here stays editable afterwards.</p>
          )}
          <div className="flex gap-2">
            <button className="rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm text-slate-200 hover:border-slate-500"
                    onClick={onCancel}>Cancel</button>
            <button className="rounded-md bg-emerald-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-40"
                    disabled={busy || (mode === 'edit' && !dirty)} onClick={submit}>
              {busy ? 'Saving…' : submitLabel ?? (mode === 'create' ? 'Add label' : 'Save changes')}
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}

import {surfaceNames} from '../types'
import { GeometryImage } from './GeometryImage'
import { useState } from 'react'
import type { Label } from '../types'
import { labelTitle, labelWidthMm } from '../types'

interface Props {
  ams: boolean
  labels: Label[]
  selectedId: string | null
  dirtyId: string | null
  checked: Set<string>
  onSelect: (id: string) => void
  onOpen: (id: string) => void
  onToggle: (id: string) => void
  onToggleAll: (ids: string[], on: boolean) => void
  onQty: (id: string, qty: number) => void
  onDuplicate: (id: string) => void
  onDelete: (id: string) => void
  onMove: (ids: string[]) => void
  activeTags: string[]
  onTagsChange: (tags: string[]) => void
}

export function LabelList(props: Props) {
  const { labels, selectedId, dirtyId, checked } = props
  const [query, setQuery] = useState('')

  const [drop, setDrop] = useState('')
  const q = query.trim().toLowerCase()
  const { activeTags } = props
  const allTags = [...new Set(labels.flatMap((l) => l.tags))].sort()
  const visible = labels
    .filter((l) => !q ||
      [l.name, l.text1.text, l.text2.text, l.hardware, ...l.tags].join(' ').toLowerCase().includes(q))
    // Every active tag must be present — narrowing, not widening, which is what you want
    // when you're hunting for one bin's labels.
    .filter((l) => activeTags.every((t) => l.tags.includes(t)))

  function move(from: number, to: number) {
    setDrop('')
    if (to < 0 || to >= visible.length || from === to) return
    // Keep filtered-out labels in their original slots.
    const order = visible.map(l => l.id)
    const slots = new Set(order)
    order.splice(to, 0, ...order.splice(from, 1))
    let index = 0
    props.onMove(labels.map(l => slots.has(l.id) ? order[index++] : l.id))
  }

  const toggleTag = (t: string) =>
    props.onTagsChange(activeTags.includes(t)
      ? activeTags.filter((x) => x !== t)
      : [...activeTags, t])

  const allChecked = visible.length > 0 && visible.every((l) => checked.has(l.id))

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mb-2 flex items-center gap-2">
        <input
          className="w-full rounded-md border border-slate-700 bg-slate-800 px-2 py-1.5 text-sm text-slate-100 focus:border-emerald-500 focus:outline-none"
          placeholder={`Search ${labels.length} labels…`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <label className="flex shrink-0 items-center gap-1.5 text-xs text-slate-400" title="Include all visible labels on the plate">
          <input type="checkbox" aria-label="Select all visible labels" checked={allChecked} disabled={!visible.length}
            ref={node => { if (node) node.indeterminate = !allChecked && visible.some(l => checked.has(l.id)) }}
            onChange={e => props.onToggleAll(visible.map(l => l.id), e.target.checked)} />
          All
        </label>
      </div>

      {!!allTags.length && (
        <div className="mb-2 flex flex-wrap items-center gap-1">
          {allTags.map((t) => (
            <button key={t} onClick={() => toggleTag(t)}
                    className={`rounded-full border px-2 py-0.5 text-[11px] transition ${
                      activeTags.includes(t)
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-200'
                        : 'border-slate-700 text-slate-400 hover:border-slate-500 hover:text-slate-200'
                    }`}>
              {t}
            </button>
          ))}
          {!!activeTags.length && (
            <button onClick={() => props.onTagsChange([])}
                    className="px-1 text-[11px] text-slate-500 hover:text-slate-300">clear</button>
          )}
        </div>
      )}

      <ul aria-describedby="selection-guide" className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
        {visible.map((l, index) => {
          const active = l.id === selectedId
          return (
            <li key={l.id} data-slot={index} className={drop === l.id ? "ring-2 ring-emerald-500 rounded-lg" : ""}>
              <div
                className={`group flex items-center gap-1 rounded-lg border px-1 py-1.5 ${
                  active ? 'border-emerald-500 bg-emerald-500/10' : 'border-slate-800 bg-slate-900/60 hover:border-slate-600'
                }`}
              >
                <button className="shrink-0 touch-none cursor-grab select-none text-slate-400 active:cursor-grabbing"
                  aria-label={'Move ' + labelTitle(l)} title="Drag to reorder or use the up and down arrow keys"
                  onKeyDown={e => {
                    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
                    e.preventDefault()
                    move(index, index + (e.key === 'ArrowDown' ? 1 : -1))
                  }}
                  onPointerDown={e => {
                    if (e.button === 0) e.currentTarget.setPointerCapture(e.pointerId)
                  }}
                  onPointerMove={e => {
                    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
                    const list = e.currentTarget.closest('ul')!
                    const rect = list.getBoundingClientRect()
                    if (e.clientY < rect.top + 18) list.scrollTop -= 10
                    if (e.clientY > rect.bottom - 18) list.scrollTop += 10
                    const slot = document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('li[data-slot]')
                    setDrop(slot ? visible[Number(slot.dataset.slot)]?.id ?? '' : '')
                  }}
                  onPointerCancel={()=>setDrop('')}
                  onPointerUp={e => {
                    const slot = document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('li[data-slot]')
                    move(index, slot ? Number(slot.dataset.slot) : -1)
                  }}>
                  <svg width="20" height="36" viewBox="0 0 20 36" fill="currentColor" aria-hidden="true">
                    <circle cx="10" cy="11" r="2"/><circle cx="10" cy="18" r="2"/><circle cx="10" cy="25" r="2"/>
                  </svg>
                </button>
                <input
                  aria-label={'Include ' + labelTitle(l)}
                  type="checkbox"
                  checked={checked.has(l.id)}
                  onChange={() => props.onToggle(l.id)}
                  title="Include on the build plate"
                />
                <button className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        onClick={() => props.onSelect(l.id)}
                        onDoubleClick={() => props.onOpen(l.id)} title="Click to preview · double-click to edit">
                  <GeometryImage
                    job={{ label: l, ams: props.ams }}
                    alt=""
                    loading="lazy"
                    className="hidden h-6 w-16 shrink-0 rounded-sm object-contain sm:block"
                  />
                  <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm text-slate-100">{labelTitle(l)}</span>
                    {dirtyId === l.id && <span className="text-[10px] text-amber-400" title="Unsaved changes">●</span>}
                  </div>
                  <div className="truncate text-[11px] text-slate-500">
                    {l.target==='case'?'Case':(l.target==='hf'?'HF':'Gridfinity')+' · '+l.width_u+'U'} · {+labelWidthMm(l).toFixed(1)} mm · {surfaceNames[l.surface]}
                    {l.fastener.show ? ` · ${l.fastener.head}/${l.fastener.driver}` : ''}
                    {l.hardware !== 'none' ? ` · ${l.hardware.replace(/_/g, ' ')}` : ''}
                  </div>
                  {!!l.tags.length && (
                    <div className="truncate text-[10px] text-emerald-300/70">
                      {l.tags.map((t) => `#${t}`).join(' ')}
                    </div>
                  )}
                  </div>
                </button>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={l.qty}
                  onChange={(e) => props.onQty(l.id, Math.min(50, Math.max(1, Math.floor(Number(e.target.value)))))}
                  className="w-12 rounded border border-slate-700 bg-slate-800 px-1 py-0.5 text-center text-xs text-slate-200"
                  title="Copies on the build plate"
                />
                <button className="px-1 text-xs text-slate-400 opacity-0 transition hover:text-emerald-300 group-hover:opacity-100"
                        onClick={() => props.onOpen(l.id)} title="Edit">✎</button>
                <button className="px-1 text-xs text-slate-400 opacity-0 transition hover:text-emerald-300 group-hover:opacity-100"
                        onClick={() => props.onDuplicate(l.id)} title="Duplicate">⧉</button>
                <button className="px-1 text-xs text-slate-400 opacity-0 transition hover:text-red-400 group-hover:opacity-100"
                        onClick={() => props.onDelete(l.id)} title="Delete">✕</button>
              </div>
            </li>
          )
        })}
        {visible.length === 0 && (
          <li className="rounded-lg border border-dashed border-slate-700 p-4 text-center text-sm text-slate-500">
            {labels.length
              ? (activeTags.length ? 'No labels carry all of those tags.' : 'No labels match that search.')
              : 'No labels yet — add one to get started.'}
          </li>
        )}
      </ul>
    </div>
  )
}

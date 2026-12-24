import { useEffect, useState } from 'react'
import type { Label } from './types'

export interface Printer {
  name: string
  width: number
  depth: number
  height: number
  nozzle: number
  layer: number
  ams: boolean
  slicer: string
  preset: string
}
declare global {
  interface Window {
    currentPrinter?: () => Printer | null
    openPrinters?: () => void
  }
}

export function usePrinter() {
  const [printer, setPrinter] = useState(() => window.currentPrinter?.() ?? null)
  useEffect(() => {
    const update = () => setPrinter(window.currentPrinter?.() ?? null)
    update()
    window.addEventListener('printerchange', update)
    return () => window.removeEventListener('printerchange', update)
  }, [])
  return printer
}

export function printerNotes(p: Printer | null, ams: boolean) {
  if (!p) return []
  const notes: string[] = []
  if (ams && !p.ams) notes.push(`${p.name} has no multicolor unit. Choose embossed or recessed text.`)
  const layers = 0.4 / p.layer
  if (ams && Math.abs(layers - Math.round(layers)) > 0.01)
    notes.push(`Flush text is 0.4 mm deep, which ${p.layer} mm layers don't divide evenly. Use 0.1 or 0.2 mm.`)
  if (p.nozzle > 0.4) notes.push(`Small text may not print clearly with a ${p.nozzle} mm nozzle.`)
  return notes
}

const key = 'makerworkbox.handoff'
export interface Handoff { nameplate?: Label["nameplate"]; title?:string; size?:number; target: Label['target']; width_u: number; texts: string[]; count: number; widths?: number[] }

/** Read and remove a request from the bin designers or dashboard. */
export function takeHandoff(): Handoff | null {
  try {
    const raw = sessionStorage.getItem(key)
    if (!raw) return null
    sessionStorage.removeItem(key)
    const { system, units, texts, count, widths, nameplate, title, size } = JSON.parse(raw)
    if (!['gf', 'hf', 'case'].includes(system) || !Number.isFinite(units) || !Array.isArray(texts) || !Number.isInteger(count) || count < 1 || count > 200) return null
    if (widths !== undefined && (!Array.isArray(widths) || widths.length !== texts.length ||
        widths.some(n => !Number.isFinite(n) || n < 0.25 || n > 8))) return null
    if (system === 'case') {
      if (!Number.isFinite(nameplate?.width) || !Number.isFinite(nameplate.height) || typeof title !== 'string' || !Number.isFinite(size)) return null
      return {target:'case', nameplate, title, size, width_u:1, texts:[], count:1}
    }
    return { widths, target: system === 'hf' ? 'hf' : 'gridfinity', width_u: units, texts: texts.filter(t => typeof t === 'string'), count }
  } catch { return null }
}
export function onHandoff(receive: () => void) {
  const listen = (e: StorageEvent) => { if (e.key === key && e.newValue) receive() }
  window.addEventListener('storage', listen)
  return () => window.removeEventListener('storage', listen)
}
export function matching(base: Label, { target, width_u, nameplate, title, size }: Handoff): Label {
  const flush = window.currentPrinter?.()?.ams === false && base.surface === 'flush'
  const overrides = new Set(base.overrides ?? []).add('target')
  if (flush) overrides.add('surface')
  if (target === 'case') return { ...base, surface:flush?'emboss':base.surface, target, nameplate, name:title || '', overrides:[...overrides],
    text1:{...base.text1, text:title || '', align:'center', size:Math.min(size || 5,11,nameplate!.height * 0.6)} }
  return { ...base, target, width_u, surface: flush ? 'emboss' : base.surface, overrides: [...overrides] }
}

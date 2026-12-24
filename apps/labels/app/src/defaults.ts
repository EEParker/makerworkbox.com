import { emptyLabel, type Label, type Setting } from './types'

export const settings: Setting[] = ['target','font','surface','text_color','backward_compatible']
export type Defaults = Pick<Label, Exclude<Setting,'font'>> & {font:string}
export function defaultsFor(l: Label = emptyLabel()): Defaults {
  const {target, surface, text_color, backward_compatible} = l
  return {target, font:l.text1.font, surface, text_color, backward_compatible}
}
export function different(l:Label, d:Defaults, k:Setting) {
  if (k === 'backward_compatible' && l.width_u !== 1) return false
  return l.overrides?.includes(k) || defaultsFor(l)[k] !== d[k] || (k === 'font' && l.text2.font !== d.font)
}
export function applySetting(l:Label, d:Defaults, k:Setting):Label {
  if (l.target==='case' && k==='target') return l
  const overrides = l.overrides?.filter(key => key !== k)
  if (k === 'font') return {...l, overrides, text1:{...l.text1,font:d.font},text2:{...l.text2,font:d.font}}
  return {...l, overrides, [k]:d[k]}
}
export function withDefaults(d: Defaults) {
  return settings.reduce((label,k)=>applySetting(label,d,k),emptyLabel())
}
export function changeDefaults(rows:Label[], before:Defaults, after:Defaults, k:Setting) {
  return rows.map(l => k === 'backward_compatible' && l.width_u !== 1 ? l : different(l,before,k)
    ? {...l, overrides:[...new Set([...(l.overrides ?? []),k])]}
    : applySetting(l,after,k))
}

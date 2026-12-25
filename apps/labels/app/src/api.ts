import { emptyLabel, labelTitle, labelWidthMm, labelHeightMm } from './types'
import type { FitReport, Label, PlateEstimate, PlateSettings } from './types'
import { defaultsFor, withDefaults, settings, type Defaults } from './defaults'
import catalog from './catalog.json'

const key = 'makerworkbox.labels.v1'
const settingsKey = key + '.plate'
export function validate(item: Label): Label {
  const base = emptyLabel()
  const l = {
    ...base,
    ...item,
    text1: { ...base.text1, ...item.text1 },
    text2: { ...base.text2, ...item.text2 },
    fastener: { ...base.fastener, ...item.fastener },
  }
  const f = l.fastener
  if (
    !item ||
    (l.overrides !== undefined && (!Array.isArray(l.overrides) || !l.overrides.every(k => settings.includes(k)))) ||
    typeof item !== 'object' ||
    !/^[a-zA-Z0-9_-]{0,128}$/.test(l.id) ||
    Array.isArray(item) ||
    !Number.isInteger(l.qty) ||
    l.qty < 1 ||
    l.qty > 50 ||
    !Number.isFinite(l.width_u) ||
    l.width_u < 0.25 ||
    l.width_u > 8 ||
    typeof l.name !== 'string' ||
    typeof l.id !== 'string' ||
    !['gridfinity', 'hf', 'case'].includes(l.target) ||
    (l.target === 'case' && (!l.nameplate || !Number.isFinite(l.nameplate.width) || !Number.isFinite(l.nameplate.height) ||
      l.nameplate.width < 5 || l.nameplate.width > 600 || l.nameplate.height < 5 || l.nameplate.height > 30)) ||
    !['emboss', 'deboss', 'flush'].includes(l.surface) ||
    !Array.isArray(l.tags) ||
    l.tags.some((t) => typeof t !== 'string') ||
    typeof l.text_color !== 'string' ||
    !/^#[a-f0-9]{6}$/i.test(l.text_color) ||
    !catalog.hardware.includes(l.hardware) ||
    !catalog.fastener_heads.includes(f.head) ||
    !catalog.fastener_drivers.includes(f.driver) ||
    !catalog.fastener_threads.includes(f.threads) ||
    !catalog.fastener_shafts.includes(f.shaft) ||
    [f.show, f.flange, f.security, l.backward_compatible].some((b) => typeof b !== 'boolean')
  )
    throw Error('Invalid label settings.')
  for (const t of [l.text1, l.text2])
    if (
      typeof t.text !== 'string' ||
      t.text.length > 200 ||
      !catalog.fonts.includes(t.font) ||
      !catalog.font_styles.includes(t.style) ||
      !['left', 'center', 'right'].includes(t.align) ||
      ![t.size, t.dx, t.dy].every(Number.isFinite) ||
      t.size < 1 ||
      t.size > 11 ||
      Math.abs(t.dx) > 50 ||
      Math.abs(t.dy) > 50
    )
      throw Error('Invalid text settings.')
  return l
}
function stamp(item: Label): Label {
  const now = new Date().toISOString()
  return validate({
    ...item,
    id: item.id || crypto.randomUUID(),
    created_at: item.created_at || now,
    updated_at: now,
  })
}
function getDefaults(): Defaults {
  const stored = JSON.parse(localStorage.getItem(key) || 'null')
  return stored?.defaults ?? defaultsFor()
}
function save(list: Label[], defaults = getDefaults()) {
  if (new Set(list.map((l) => l.id)).size !== list.length) throw Error('Duplicate label IDs.')
  localStorage.setItem(key, JSON.stringify({labels:list, defaults}))
  return list
}
function library(): Label[] {
  const data = localStorage.getItem(key)
  if (data) {
    const stored = JSON.parse(data)
    return Array.isArray(stored) ? stored : stored.labels
  }
  const examples = ['M3 x 12', 'M4 x 20', 'M3', 'M4', 'M3', 'Ferrules'].map((text, i) => {
    const l = emptyLabel()
    l.name = [
      'M3 socket cap 12mm',
      'M4 socket cap 20mm',
      'M3 nylon lock nuts',
      'M4 washers',
      'M3 heat-set inserts',
      'Wire ferrules',
    ][i]
    l.text1.text = text
    if (i < 2) l.fastener = { ...l.fastener, show: true, driver: 'hex' }
    else if (i < 5) l.hardware = ['nut_nylon', 'washer', 'threaded_insert'][i - 2]
    else {
      l.text2.text = '22-16'
      l.width_u = 2
      l.backward_compatible = false
    }
    return stamp(l)
  })
  return save(examples)
}
function find(id: string) {
  const label = library().find((l) => l.id === id)
  if (!label) throw Error('Label no longer exists.')
  return label
}
type Plate = PlateSettings & { label_ids: string[]; ams_flush: boolean; surface?:Label["surface"] }
// Keep Flush labels clear of the front purge zone and leave room for a rear tower.
const amsFront = 30
const amsRear = 40
function layout(p: Plate, source = p.label_ids.map(find)) {
  const labels = source.map(l=>p.surface?{...l,surface:p.surface}:l).sort((a, b) => labelWidthMm(b) - labelWidthMm(a))
  const ams = p.ams_flush || labels.every((l) => l.surface === 'flush')
  const { plate_x, plate_y, gap } = p
  const placements: PlateEstimate['placements'] = []
  const parts = labels.reduce((n, l) => n + l.qty, 0)
  const fail = (message: string) => ({
    parts,
    plate_x,
    plate_y,
    placements: [],
    fits: false,
    rows: 0,
    used_y: 0,
    message,
  })
  if (
    !parts ||
    ![plate_x, plate_y, gap].every(Number.isFinite) ||
    gap < 0 ||
    plate_x > 2000 ||
    plate_y > 2000
  )
    return fail('Check the bed size, spacing and selection.')
  if (!ams && labels.some((l) => l.surface === 'flush'))
    return fail('Choose Flush for the whole plate or separate flush labels.')
  if (
    ams &&
    new Set(
      labels
        .filter((l) => l.text1.text.trim() || l.text2.text.trim() || l.fastener.show || l.hardware !== 'none')
        .map((l) => l.text_color.toUpperCase()),
    ).size > 3
  )
    return fail('Choose at most three marking colors per multicolor plate.')
  const xmax = plate_x - 5,
    ymax = plate_y - (ams ? amsRear : 5)
  let rowHeight = 0, x = 5,
    y = ams ? amsFront : 5,
    rows = 1
  for (const l of labels)
    for (let i = 0; i < l.qty; i++) {
      const w = labelWidthMm(l), h = labelHeightMm(l)
      if (w > xmax - 5) return fail('A label exceeds the printable width.')
      if (x + w > xmax) {
        x = 5
        y += rowHeight + gap
        rowHeight = 0
        rows++
      }
      rowHeight = Math.max(rowHeight, h)
      if (y + rowHeight > ymax) return fail('Plate full. Reduce quantities or split the plate.')
      placements.push({ label_id: l.id, title: labelTitle(l), x, y, w, h })
      x += w + gap
    }
  return { surface:p.surface, parts, plate_x, plate_y, placements, fits: true, rows, used_y: y + rowHeight, message: '', ams, labels }
}

let worker: Worker | undefined,
  serial = 0
const pending = new Map<number, { done: (value: unknown) => void; fail: (e: Error) => void }>()
function render<T>(job: object, signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted()
    if (!worker) {
      worker = new Worker(new URL('/labels/engine/render.js', document.baseURI), { type: 'module' })
      worker.onmessage = ({ data }) => {
        const task = pending.get(data.id)
        if (!task) return
        if (data.progress != null) {
          window.dispatchEvent(new CustomEvent('label-progress', { detail: data.progress }))
          return
        }
        if (data.error) task.fail(Error(data.error))
        else task.done(data.result)
      }
      worker.onerror = () => {
        worker?.terminate()
        worker = undefined
        for (const t of pending.values()) t.fail(Error('Label engine could not start. Reload the page.'))
      }
    }
    const id = ++serial
    function clear() {
      pending.delete(id)
      signal?.removeEventListener('abort', abort)
      if (!pending.size) window.dispatchEvent(new CustomEvent('label-progress', { detail: null }))
    }
    function abort() {
      clear()
      reject(new DOMException('Cancelled', 'AbortError'))
    }
    signal?.addEventListener('abort', abort, { once: true })
    pending.set(id, {
      done: (v) => {
        clear()
        resolve(v as T)
      },
      fail: (e) => {
        clear()
        reject(e)
      },
    })
    worker.postMessage({ id, job })
  })
}
const bytes = async (job: object, signal?: AbortSignal) =>
  (await render<Uint8Array<ArrayBuffer>>(job, signal)).buffer
function single(l: Label, ams: boolean, preview = false, fmt = '3mf') {
  return {
    labels: [l],
    ams,
    preview,
    fmt,
    placements: [{ label_id: l.id, x: preview ? 0 : 5, y: preview ? 0 : ams ? amsFront : 5 }],
  }
}
export const api = {
  defaults: getDefaults,
  async caseLabels(items:{text:string,units:number}[]) {
    const printer=window.currentPrinter?.()
    const plate=await api.settings()
    if(printer){plate.plate_x=printer.width;plate.plate_y=printer.depth}
    const base=withDefaults(getDefaults())
    const surface=printer?.ams===false && base.surface==='flush'?'emboss':base.surface
    const labels=items.map(({text,units})=>validate({...base,id:crypto.randomUUID(),name:text,target:'gridfinity',qty:1,surface,width_u:units,text1:{...base.text1,text}}))
    const jobs=[]
    while(labels.length){
      const settings={...plate,label_ids:[],ams_flush:surface==='flush',surface}
      let count=1,plan=layout(settings,labels.slice(0,1))
      if(!plan.fits)throw Error(plan.message)
      while(count<labels.length){
        const next=layout(settings,labels.slice(0,count+1))
        if(!next.fits)break
        count++;plan=next
      }
      jobs.push({kind:'labels',name:'Case bin labels '+(jobs.length+1),width:plate.plate_x,depth:plate.plate_y,
        blob:new Blob([await bytes({...plan,printer,plate:true})],{type:'model/3mf'})})
      labels.splice(0,count)
    }
    return jobs
  },
  async nameplate(item:Label, plate:PlateSettings) {
    const label=validate(item)
    if (label.target!=='case') throw Error('Choose a case nameplate.')
    const ams = label.surface==='flush'
    if (labelWidthMm(label)+10>plate.plate_x || labelHeightMm(label)+(ams?amsFront+amsRear:10)>plate.plate_y)
      throw Error('The nameplate exceeds this build plate.')
    const project = await bytes({...single(label,ams),...plate,printer:window.currentPrinter?.()})
    // Give flush text relief in the monochrome assembly preview only.
    const mesh = await bytes(single(ams?{...label,surface:'emboss'}:label,false,false,'stl'))
    return {label,mesh:new Uint8Array(mesh),project:new Uint8Array(project),plate}
  },
  saveGrid: (list:Label[], defaults:Defaults, original:Label[], prior:Defaults) => {
    if (JSON.stringify(library()) !== JSON.stringify(original) || JSON.stringify(getDefaults()) !== JSON.stringify(prior))
      throw Error('The library changed in another tab. Reload before editing again.')
    return save(list.map(validate), defaultsFor(validate(withDefaults(defaults))))
  },
  list: async () => library(),
  settings: async (): Promise<PlateSettings> =>
    JSON.parse(localStorage.getItem(settingsKey) || 'null') ?? { plate_x: 250, plate_y: 250, gap: 3 },
  saveSettings: async (p: PlateSettings) => {
    localStorage.setItem(settingsKey, JSON.stringify(p))
    return p
  },
  create: async (l: Label) => {
    const item = stamp(l)
    save([...library(), item])
    return item
  },
  createMany: async (list: Label[]) => {
    const items = list.map(stamp)
    save([...library(), ...items])
    return items
  },
  update: async (id: string, l: Label) => {
    find(id)
    const item = stamp({ ...l, id })
    save(library().map((v) => (v.id === id ? item : v)))
    return item
  },
  remove: async (id: string) => {
    save(library().filter((l) => l.id !== id))
  },
  reorder: async (ids: string[]) => save([...ids.map(find), ...library().filter((l) => !ids.includes(l.id))]),
  importLibrary: async (labels: Label[], defaults:Defaults = defaultsFor()) =>
    save(
      labels.map((l) => {
        if (!l || typeof l !== 'object' || Array.isArray(l) || !l.text1 || !l.text2)
          throw Error('Invalid label backup.')
        return stamp(l)
      }), defaultsFor(validate(withDefaults(defaults))),
    ),
  bulkCreate: async (text: string, template: Label) => {
    const items: Label[] = []
    for (const line of text.split(/\r?\n/).map((s) => s.trim())) {
      if (!line || line.startsWith('#')) continue
      const [a, b = ''] = line.split(/[|\t](.*)/).map((s) => s.trim())
      if (a || b)
        items.push(
          stamp({
            ...template,
            id: '',
            name: a || b,
            text1: { ...template.text1, text: a },
            text2: { ...template.text2, text: b },
          }),
        )
    }
    save([...library(), ...items])
    return items
  },
  plateModel: (id: string, ams = false, surface?:Label["surface"]) => {
    const l = surface ? {...find(id),surface} : find(id)
    const job = single(l, ams || l.surface === 'flush')
    job.placements = [{ label_id: l.id, x: 0, y: 0 }]
    return bytes(job)
  },
  preview: (l: Label, signal?: AbortSignal) => bytes(single(l, l.surface === 'flush', true), signal),
  fitCheck: (l: Label, signal?: AbortSignal) =>
    render<FitReport>({ ...single(l, l.surface === 'flush', true), fit: true }, signal),
  /** What the CAD editor needs to change a label. */
  edition: (label: Label) =>
    render<{ files: Record<string, string | Uint8Array>; library: string; settings: object; call: string }>({ edit: label }),
  plateEstimate: async (p: Plate): Promise<PlateEstimate> => layout(p),
}

export type ImageJob =
  | { label: Label; ams: boolean }
  | { icon: 'hardware'; name: string }
  | { icon: 'driver'; driver: string }
  | { icon: 'head'; head: string; driver: string; flange: boolean }
  | ({ icon: 'fastener' } & Label['fastener'])

export async function image(job: ImageJob, signal: AbortSignal) {
  const data = await bytes({ image: true, ...job }, signal)
  return URL.createObjectURL(new Blob([data], { type: 'image/svg+xml' }))
}

type Format = 'stl' | '3mf'
type Model =
  | { type: 'plate'; settings: Plate }
  | { type: 'accessory'; kind: string; width: number; fmt: Format }
  | { type: 'label'; id: string; ams: boolean; surface?:Label["surface"]; fmt: Format; plate: PlateSettings }

export async function generate(model: Model, signal?: AbortSignal) {
  const fmt = model.type === 'plate' ? '3mf' : model.fmt
  let job: object
  if (model.type === 'plate') {
    const plan = layout(model.settings)
    if (!plan.fits) throw Error(plan.message)
    job = { ...plan, plate: true }
  } else if (model.type === 'accessory') {
    const { width, kind } = model
    const accessory = [1, 10, 11, 20, 21][catalog.accessories.indexOf(kind)]
    if (!accessory) throw Error('Unknown accessory.')
    if (!Number.isFinite(width) || width < 0.25 || width > 8)
      throw Error('Choose a width from 0.25 to 8 units.')
    job = { accessory, width, fmt }
  } else {
    const original = find(model.id)
    const l = model.surface ? {...original,surface:model.surface} : original
    const ams = fmt === '3mf' && (model.ams || l.surface === 'flush')
    if (ams) {
      const { plate_x, plate_y } = model.plate
      if (!(labelWidthMm(l) + 10 <= plate_x && amsFront + labelHeightMm(l) + amsRear <= plate_y && plate_x <= 2000 && plate_y <= 2000))
        throw Error('Check the bed size. Flush labels need 5 mm on each side, 30 mm in front and 40 mm behind.')
    }
    job = { ...single(l, ams, false, fmt), ...model.plate }
  }
  return new Blob([await bytes({ ...job, printer: window.currentPrinter?.() }, signal)], { type: fmt === 'stl' ? 'model/stl' : 'model/3mf' })
}

export function slicerChoice(title: string, name: string, model: Model) {
  return { title, name, get: (signal: AbortSignal) => generate(model, signal) }
}

export function backupLibrary() {
  const data = JSON.stringify({ version: 2, defaults:getDefaults(), labels: library() }, null, 2)
  saveFile(new Blob([data], { type: 'application/json' }), 'cullenect-labels.json')
}

export async function download(model: Model) {
  const name = model.type === 'label' ? labelTitle(find(model.id))
    : model.type === 'accessory' ? model.kind : 'label-plate'
  const blob = await generate(model)
  saveFile(blob, name.replace(/[^\w.-]/g, '-') + (blob.type === 'model/stl' ? '.stl' : '.3mf'))
}

function saveFile(blob: Blob, filename: string) {
  const a = document.createElement('a')
  a.download = filename
  a.href = URL.createObjectURL(blob)
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}

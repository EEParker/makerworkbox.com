import create from '/bins/lib/openscad/openscad.js'
import { unzipSync, strFromU8 } from '/bins/lib/fflate.js'
import { project } from './project.js'

const read = async (path) => {
  const r = await fetch(path)
  if (!r.ok) throw Error('Unable to load ' + path)
  return r
}
// Register the message handler synchronously. A cold fetch must never drop the first export.
let source, fonts, before, parts, ink
async function initialize() {
  source = await (await read('./scad/Cullenect.scad')).text()
  fonts = await (await read('./fonts.json')).json()
  // The slide-in case insert has rounded corners and 0.5 mm bevels on both faces.
  // Leave 2 mm under the slide rails, including on shallow holders.
  const iconScale = 'scale(gridfinity?[1,1,1]:[min(1,(labelY-4)/11),min(1,(labelY-4)/11),1])'
  source = source.replace('translate(fastener_pos){', 'translate(fastener_pos) ' + iconScale + ' {')
    .replace('cube([flangeX,labelY,layer]', 'cube([flangeX,gridfinity?labelY:11,layer]')
    .replace('translate(hardware_pos){','translate(hardware_pos) ' + iconScale + ' {')
    .replace('labelX-driverX/2', 'labelX-driverX/2-(gridfinity?0:2.5)')
    .replace('labelX-(hardX/2)-marginRight','labelX-(hardX/2)-max(marginRight,gridfinity?marginRight:2.5)')
  source = source.replace('module cullenect_base() {', `
module case_insert() {
  module section(z, inset) {
    translate([2,2,z]) linear_extrude(height=0.001)
      offset(r=2-inset,$fn=48) square([labelX-4,labelY-4]);
  }
  hull() {
    section(0,0.5);
    section(0.5,0);
    section(labelZ-0.501,0);
    section(labelZ-0.001,0.5);
  }
}
module cullenect_base() {
  if (!gridfinity) case_insert(); else
`)
  before = source.split('// Emboss or Deboss everything')[0]
  if (!before.includes('module everything()') || before === source) throw Error('Check Cullenect revision')
  parts =
    before +
    `
 module markings() {
   translate([0,0,labelZ-0.4]) linear_extrude(height=0.5,convexity=10)
     projection(cut=false) everything();
 }
 if(workshop_part==1) difference(){cullenect_base(); markings();}
 else intersection(){cullenect_base(); markings();}
}
cullenect_label_generate();`
  ink = before + 'everything(); } cullenect_label_generate();'
}
const files = new Map(),
  cache = new Map()
const weight = ['Thin', 'ExtraLight', 'Light', 'Regular', 'Medium', 'SemiBold', 'Bold', 'ExtraBold', 'Black']
function face(font, style) {
  const family = font.toLowerCase().replaceAll(' ', '-')
  const italic = style.includes('Italic')
  const target = (1 + weight.indexOf(style.replace(/ ?Italic/, '') || 'Regular')) * 100
  const rank = (name) =>
    Math.abs(Number(name.match(/-(\d+)-/)[1]) - target) + (name.includes('italic') === italic ? 0 : 450)
  return [...fonts[family]].sort((a, b) => rank(a) - rank(b))[0]
}
async function loadFonts(defs) {
  const loaded = {}
  for (const k of ['Text1', 'Text2'])
    if (defs[k + '_Font']) {
      const name = face(defs[k + '_Font'], defs[k + '_Font_Style'])
      if (!files.has(name)) files.set(name, new Uint8Array(await (await read('./' + name)).arrayBuffer()))
      loaded[name] = files.get(name)
    }
  return loaded
}
async function run(code, defs, fmt = '3mf') {
  const key = JSON.stringify([code === source ? 0 : code === parts ? 1 : code === ink ? 2 : code, defs, fmt])
  if (cache.has(key)) return cache.get(key)
  const logs = []
  const m = await create({ printErr: (s) => logs.push(s) })
  const fs = m.FS
  fs.mkdir('/fonts')
  m.ENV.FONTCONFIG_FILE = '/fonts.conf'
  fs.writeFile('/fonts.conf', '<fontconfig><dir>/fonts</dir><cachedir>/tmp</cachedir></fontconfig>')
  for (const [name, data] of Object.entries(await loadFonts(defs))) fs.writeFile('/fonts/' + name, data)
  fs.writeFile('/Cullenect.scad', source)
  fs.writeFile('/job.scad', code)
  const args = ['--backend', 'Manifold', '-o', '/result.' + fmt]
  if (fmt === 'stl') args.push('--export-format', 'binstl')
  if (fmt === '3mf') args.push('-O', 'export-3mf/color-mode=model', '-O', 'export-3mf/material-type=color')
  for (const [name, v] of Object.entries(defs)) args.push('-D', name + '=' + JSON.stringify(v))
  const result = m.callMain([...args, '/job.scad'])
  if (result || logs.some((l) => l.includes("Can't get font")))
    throw Error(
      logs
        .filter((l) => /WARNING|ERROR/.test(l))
        .slice(-4)
        .join(' ') || 'Empty model. Check the text and icon settings.',
    )
  const bytes = fs.readFile('/result.' + fmt)
  if (cache.size >= 48) cache.delete(cache.keys().next().value)
  cache.set(key, bytes)
  return bytes
}
function defines(l) {
  const f = l.fastener
  const d = {
    ...(l.target === 'case' ? { gridfinity:false, labelXmm:l.nameplate.width, labelYmm:l.nameplate.height, labelZmm:2 } : {}),
    Select_Output: 0,
    label_width: l.width_u,
    backward_compatible: l.width_u === 1 && l.backward_compatible,
    label_surface: { emboss: 0, deboss: 1, flush: 2 }[l.surface],
    Text_Color: l.text_color,
    Show_Fastener: f.show,
    Fastener_Head: f.head,
    Fastener_Shaft: f.shaft,
    Fastener_Threads: f.threads,
    Fastener_Driver: f.driver,
    Fastener_Head_Flange: f.flange,
    Fastener_Driver_Security: f.security,
    Select_Hardware: l.hardware,
  }
  for (const [i, t] of [l.text1, l.text2].entries()) {
    const k = 'Text' + (i + 1)
    Object.assign(d, {
      [k]: t.text,
      [k + '_Align']: t.align,
      [k + '_Font']: t.font,
      [k + '_Font_Style']: t.style,
      [k + '_Font_Size']: t.size,
      [k + '_XY']: [t.dx, t.dy],
    })
  }
  return d
}
// The label as a library, its settings and the call after them, for the CAD editor.
async function edition(l) {
  // With text that is made smaller to fit beside the icon, as in the preview.
  const { d: settings } = await prepare(l, l.surface === 'flush')
  const library = 'Cullenect.scad'
  const call = 'selected_model();'
  const at = source.lastIndexOf('\n' + call)
  if (at < 0) throw Error('Check Cullenect revision')
  const notices = await (await read('/labels/licenses.txt')).text()
  return { files: { 'licenses.txt': notices, ...(await loadFonts(settings)), [library]: source.slice(0, at + 1) }, library, settings, call }
}
const model = (b) => strFromU8(unzipSync(b)['3D/3dmodel.model'])
const mesh = (b) =>
  model(b)
    .match(/<mesh>[\s\S]*?<\/mesh>/)[0]
    .replace(/ (?:pid|p[123])="[^"]*"/g, '')
function bounds(data) {
  const a = [Infinity, -Infinity, Infinity, -Infinity]
  for (const [, x, y] of model(data).matchAll(/<vertex x="([^"]+)" y="([^"]+)"/g)) {
    a[0] = Math.min(a[0], +x)
    a[1] = Math.max(a[1], +x)
    a[2] = Math.min(a[2], +y)
    a[3] = Math.max(a[3], +y)
  }
  if (!Number.isFinite(a[0])) throw Error('Empty marking')
  return a
}
async function prepare(l, ams) {
  const d = defines(l),
    icon = d.Show_Fastener || d.Select_Hardware !== 'none'
  const marked = !!(icon || d.Text1.trim() || d.Text2.trim())
  if (ams && icon && d.Text1.trim() && d.Text1_Align === 'left' && !d.Text2.trim()) {
    const left = bounds(await run(ink, { ...d, Text1: '' }))[0]
    const right = bounds(await run(ink, { ...d, Show_Fastener: false, Select_Hardware: 'none' }))[1]
    if (right > left - 0.8) {
      d.Text1_Font_Size = +(
        (d.Text1_Font_Size * (left - 0.8 - l.text1.dx)) /
        Math.max(0.01, right - l.text1.dx)
      ).toFixed(2)
      if (d.Text1_Font_Size < 2.5)
        throw Error('Text and icon overlap. Shorten the text or use a wider label.')
    }
  }
  const w = d.labelXmm ?? (l.width_u * 42 - 6), h = d.labelYmm ?? 11
  const [x, X, y, Y] = marked ? bounds(await run(l.target === "case" ? ink : source, { ...d, label_surface: 0 })) : [0, w, 0, h]
  const margin = marked && l.target === "case" ? 2 : 0
  const over = Math.max(0, margin-x) + Math.max(0, X + margin - w)
  const fits = over <= 0.05 && Math.min(y, h - Y) >= margin-0.05
  const wider = Math.ceil(((w + over + 6) * 10) / 42) / 10
  const report = {
    fits,
    label_width_mm: w,
    content_width_mm: X - x,
    overflow_mm: over,
    suggested_width_u: !d.labelXmm && over > 0.05 && wider <= 8 ? wider : null,
    suggested_text1_size: null,
    suggested_text2_size: null,
    message: fits ? '' : 'Markings extend outside the label. Reduce the font size or adjust the position.',
  }
  return { d, marked, report }
}
async function image(job) {
  if (job.label) {
    const { d } = await prepare(
      job.label,
      job.ams || job.label.surface === 'flush',
    )
    const body = before + 'projection() everything(); } cullenect_label_generate();'
    const w = d.labelXmm ?? (d.label_width * 42 - 6), h = d.labelYmm ?? 11
    const svg = strFromU8(await run(body, d, 'svg'))
    const path = svg.match(/<path[\s\S]*?\/>/)?.[0] || ''
    return new TextEncoder().encode(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="#ddd" rx="1"/><g transform="translate(0 ${h})">${path.replace('fill="lightgray"', 'fill="' + d.Text_Color + '"')}</g></svg>`,
    )
  }
  const val = (k) => JSON.stringify(job[k])
  const driver = `cullenect_driver(driver=${val('driver')});`
  const head = `difference(){cullenect_head(head=${val('head')},flange=${!!job.flange});${driver}}`
  const code = {
    hardware: `cullenect_hardware(${val('name')});`,
    driver: driver,
    head: head,
    fastener: `union(){${head}cullenect_shaft(shaft=${val('shaft')},threads=${val('threads')});${job.security ? 'cullenect_driver(driver="security");' : ''}}`,
  }[job.icon]
  return run('use <Cullenect.scad>\nprojection() ' + code, {}, 'svg')
}
async function generate(job, progress) {
  if (job.image) return image(job)
  if (job.edit) return edition(job.edit)
  if (job.accessory)
    return run(
      source,
      { Select_Output: job.accessory, label_width: job.width, backward_compatible: true },
      job.fmt,
    )
  const items = new Map()
  for (const [i, l] of job.labels.entries()) {
    progress(i / job.labels.length)
    const { d, marked, report } = await prepare(l, job.ams && !job.fit)
    if (job.fit) {
      if (!report.fits && report.overflow_mm > 0) {
        let factor = report.label_width_mm / report.content_width_mm
        for (let step = 0; step < 4; step++, factor *= 0.88) {
          const text1 = { ...l.text1, size: +(l.text1.size * factor).toFixed(1) }
          const text2 = { ...l.text2, size: +(l.text2.size * factor).toFixed(1) }
          if (Math.min(text1.size, text2.size) < 1 || Math.max(text1.size, text2.size) < 2.5) break
          const candidate = await prepare({ ...l, text1, text2 }, false)
          if (candidate.report.fits) {
            report.suggested_text1_size = text1.size
            report.suggested_text2_size = text2.size
            break
          }
        }
      }
      return report
    }
    if (!report.fits && (job.ams || l.target === "case")) throw Error(report.message)
    if (job.fmt === 'stl') return run(source, d, 'stl')
    if (!job.ams && !job.plate) return run(source, d)
    const meshes = []
    if (job.ams) {
      for (const n of marked ? [1, 2] : [1]) {
        meshes.push(mesh(await run(parts, { ...d, workshop_part: n })))
        progress((i + n / 2) / job.labels.length)
      }
    } else meshes.push(mesh(await run(source, d)))
    items.set(l.id, { meshes, label: l })
  }
  return project(items, job)
}
let queue = Promise.resolve()
self.onmessage = ({ data: { id, job } }) => {
  queue = queue.then(async () => {
    try {
      if (!ink) await initialize()
      const result = await generate(job, (progress) => postMessage({ id, progress }))
      postMessage({ id, result })
    } catch (e) {
      postMessage({ id, error: e.message || 'Could not render label.' })
    }
  })
}

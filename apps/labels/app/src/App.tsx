import {surfaceNames} from './types'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import meta from './catalog.json'
import { api, backupLibrary, download, generate, slicerChoice } from './api'
import { openSlicer } from './slicer.js'
import { AboutDialog } from './components/AboutDialog'
import { AccessoriesDialog } from './components/AccessoriesDialog'
import { BulkPasteDialog } from './components/BulkPasteDialog'
import { LabelDialog } from './components/LabelDialog'
import { MoreActions } from './components/MoreActions'
import { LabelList } from './components/LabelList'
import { PlatePreview, PlateView } from './components/PlatePreview'
import { Preview } from './components/Preview'
import type { Label, PlateEstimate, PlateSettings } from './types'
import { withDefaults } from './defaults'
import { LabelGrid } from './components/LabelGrid'
import { matching, onHandoff, printerNotes, takeHandoff, usePrinter, type Handoff } from './handoff'
import { emptyLabel, labelTitle } from './types'

const btn = 'rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm text-slate-200 hover:border-slate-500 hover:text-white disabled:opacity-40'
const btnPrimary = 'rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-40'

export default function App() {
  if (window.frameElement?.id==='scad-draft') return <TemplateLabel />
  return <Planner />
}

function TemplateLabel() {
  const host=parent as Window & {cancelTemplate:()=>void;editModel:(model:object)=>void}
  const label=(window.frameElement as HTMLIFrameElement & {scadLabel?:Label}).scadLabel
  return <LabelDialog mode="create" submitLabel="Open copy in SCAD" initial={label ?? withDefaults(api.defaults())}
    meta={meta} onCancel={()=>host.cancelTemplate()} onSubmit={async draft=>{
      host.editModel({ template: {origin: window.frameElement, hash:'#labels',label:draft}, name:labelTitle(draft).replace(/[^\w.-]+/g,'-'), ...await api.edition(draft) })
    }} />
}

function Planner() {
  const [progress,setProgress]=useState<number|null>(null)
  useEffect(()=>{
    const update=(e:Event)=>setProgress((e as CustomEvent).detail)
    window.addEventListener('label-progress',update)
    return ()=>window.removeEventListener('label-progress',update)
  },[])
  const [labels, setLabels] = useState<Label[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editing, setEditing] = useState<Label | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [allEstimate, setAllEstimate] = useState<PlateEstimate | null>(null)
  const [platePreview, setPlatePreview] = useState(false)
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [savedPlate, setPlate] = useState<PlateSettings>({ plate_x: 250, plate_y: 250, gap: 3 })
  const printer = usePrinter()
  // The shared printer sets the bed. The saved size returns when no printer is shared.
  const plate = useMemo(() => printer ? { ...savedPlate, plate_x: printer.width, plate_y: printer.depth } : savedPlate,
                        [savedPlate, printer])
  const [estimating, setEstimating] = useState(false)
  const [estimate, setEstimate] = useState<PlateEstimate | null>(null)
  const [busy, setBusy] = useState('')
  const [toast, setToast] = useState('')
  const [gridOpen, setGridOpen] = useState(false)
  const [newOpen, setNewOpen] = useState(false)
  const [bulkOpen, setBulkOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [surface, setSurface] = useState<Label['surface'] | undefined>(printer?.ams === false ? undefined : 'flush')
  const ams = surface === 'flush'
  useEffect(() => { if (printer) setSurface(printer.ams ? 'flush' : undefined) }, [printer])
  const [drafts, setDrafts] = useState<Label[]>([])
  const [requests, setRequests] = useState<Handoff[]>([])
  const [accessoriesOpen, setAccessoriesOpen] = useState(false)
  const [activeTags, setActiveTags] = useState<string[]>([])
  const fileRef = useRef<HTMLInputElement>(null)
  const settingsLoaded = useRef(false)

  const knownTags = useMemo(() => [...new Set(labels.flatMap((l) => l.tags))].sort(),
                             [labels])
  const selected = useMemo(() => labels.find((l) => l.id === selectedId) ?? null,
                           [labels, selectedId])

  const flash = (msg: string) => { setToast(msg); setTimeout(() => setToast(''), 3500) }

  const refresh = useCallback(async (selectFirst = false) => {
    const list = await api.list()
    setLabels(list)
    setChecked(new Set(list.map((l) => l.id)))
    if (selectFirst) setSelectedId(list[0]?.id ?? null)
    return list
  }, [])

  // Requests from the bin designers wait here while a dialog is open, so they never replace
  // an unfinished edit or change the library underneath the quick edit grid.
  const receive = useCallback(() => {
    const request = takeHandoff()
    if (request) setRequests(prev => [...prev, request])
  }, [])
  const dialogOpen = newOpen || bulkOpen || gridOpen || !!editing || accessoriesOpen || aboutOpen || platePreview
  useEffect(() => {
    if (!requests.length) return
    if (dialogOpen) { flash('Finish or close this first. Your matching labels open next.'); return }
    const [request, ...rest] = requests
    setRequests(rest)
    const base = matching(withDefaults(api.defaults()), request)
    if (request.texts.length) {
      api.createMany(request.texts.map((text, i) => ({
        ...structuredClone(base), width_u: request.widths?.[i] ?? base.width_u, name: text, text1: { ...base.text1, text },
      }))).then(created => {
        setLabels(prev => [...prev, ...created])
        setChecked(prev => new Set([...prev, ...created.map(l => l.id)]))
        setSelectedId(created[0].id)
        flash(`Added ${created.length} matching label${created.length === 1 ? '' : 's'}.`)
      }).catch(e => flash(`Could not add labels: ${e.message}`))
    } else if (request.count === 1) {
      setDrafts([base])
      setNewOpen(true)
    } else {
      setDrafts(Array.from({ length: request.count }, () => ({ ...structuredClone(base), id: crypto.randomUUID() })))
      setGridOpen(true)
    }
  }, [requests, dialogOpen])

  useEffect(() => {
    const stop = onHandoff(receive)
    refresh(true).catch((e) => flash(`Could not load the library: ${e.message}`)).then(receive)
    // Plate size is a property of your printer, so it shouldn't be re-entered every visit.
    api.settings().then((s) => { setPlate(s); settingsLoaded.current = true })
      .catch(() => { settingsLoaded.current = true })
    return stop
  }, [refresh, receive])

  // Persist plate settings after they settle, so typing a bed size isn't 3 writes per digit.
  useEffect(() => {
    if (!settingsLoaded.current) return      // don't save the defaults over the stored ones
    const timer = setTimeout(() => { api.saveSettings(savedPlate).catch(() => {}) }, 800)
    return () => clearTimeout(timer)
  }, [savedPlate])

  // Plate estimate follows the checked set + plate settings.
  useEffect(() => {
    const ids = [...checked]
    setEstimating(ids.length > 0)
    if (!ids.length) { setEstimate(null); return }
    let current = true
    setEstimate(null)
    const timer = setTimeout(() => {
      api.plateEstimate({ label_ids: ids, ...plate, ams_flush: ams, surface }).then(result => { if (current) setEstimate(result) })
        .catch(() => {})
        .finally(() => { if (current) setEstimating(false) })
    }, 200)
    return () => { current = false; clearTimeout(timer) }
  }, [checked, plate, labels, surface])

  const select = (id: string) => { setShowAll(false); setSelectedId(id) }
  const edit = (id: string) => {
    const found = labels.find((l) => l.id === id)
    if (found) { setSelectedId(id); setEditing(found) }
  }

  const saveEdited = async (updatedDraft: Label) => {
    const id = updatedDraft.id
    const updated = await api.update(id, updatedDraft)
    setLabels((prev) => prev.map((l) => (l.id === id ? updated : l)))
    setEditing(null)
    flash('Saved to the library.')
  }

  const addLabel = async (base?: Label) => {
    const seed = base ? { ...structuredClone(base), id: '', name: `${labelTitle(base)} copy` } : emptyLabel()
    const created = await api.create(seed as Label)
    setLabels((prev) => [...prev, created])
    setChecked((prev) => new Set(prev).add(created.id))
    setSelectedId(created.id)
  }

  const removeLabel = async (id: string) => {
    const target = labels.find((l) => l.id === id)
    if (!target || !confirm(`Delete "${labelTitle(target)}" from the library?`)) return
    await api.remove(id)
    const rest = labels.filter((l) => l.id !== id)
    setLabels(rest)
    setChecked((prev) => { const next = new Set(prev); next.delete(id); return next })
    if (selectedId === id) setSelectedId(rest[0]?.id ?? null)
    setEditing(null)
  }

  const setQty = async (id: string, qty: number) => {
    const target = labels.find((l) => l.id === id)
    if (!target) return
    const updated = await api.update(id, { ...target, qty }).catch(e=>{ flash(e.message); return null })
    if (!updated) return
    setLabels((prev) => prev.map((l) => (l.id === id ? updated : l)))
  }

  const move = async (ids: string[]) => {
    try { setLabels(await api.reorder(ids)) }
    catch(e) { flash((e as Error).message) }
  }

  const toggle = (id: string) =>
    setChecked((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n })

  const plateModel = (all = false) => ({
    type: 'plate' as const,
    settings: { label_ids: all ? labels.map(l => l.id) : [...checked], ...plate, ams_flush: ams, surface },
  })

  useEffect(() => {
    if (!showAll) return
    let active = true
    setAllEstimate(null)
    const timer = setTimeout(() => {
      api.plateEstimate({label_ids: labels.map(l => l.id), ...plate, ams_flush: ams, surface})
        .then(plan => { if (active) setAllEstimate(plan) })
    }, 200)
    return () => { active = false; clearTimeout(timer) }
  }, [showAll, labels, plate, surface])

  const openProject = () => {
    const choices = []
    if (estimate?.fits && checked.size) choices.push(slicerChoice(
      'Checked plate (' + estimate.parts + ')', 'label-plate', plateModel()))
    if (selectedId) choices.push(slicerChoice('Selected label', 'label',
      { type: 'label', id: selectedId, fmt: '3mf', ams, surface, plate }))
    if (choices.length) openSlicer(choices)
  }

  // A plate override leaves the library's individual surfaces intact.
  const shown = selected && (surface ? { ...selected, surface } : selected)
  const editModel = window.frameElement && (parent as Window & {editModel?: (model: object)=>void}).editModel
  const applyCaseLabel = async () => {
    if (!shown || shown.target !== 'case') return
    setBusy('case')
    try {
      const {mesh,project} = await api.nameplate(shown,plate)
      const frame = parent.document.querySelector<HTMLIFrameElement>('iframe[src*="/bins/cases/"]:not(#scad-draft)')
      const host = frame?.contentWindow as (Window & {applyNameplate?:(l:Label,mesh:Uint8Array,project:Uint8Array,plate:PlateSettings)=>void}) | null
      if (!host?.applyNameplate) throw Error('Open the matching case first.')
      host.applyNameplate(shown,mesh,project,plate)
      parent.location.hash = '#cases'
    } catch(e) { flash((e as Error).message) } finally { setBusy('') }
  }
  const editLabel = async () => {
    if (!editModel || !selected || !shown) return
    setBusy('edit')
    try {
      editModel({ template: {origin: window.frameElement, hash:'#labels',label:shown}, name: labelTitle(selected).replace(/[^\w.-]+/g, '-'), ...await api.edition(shown) })
    } catch(e) { flash((e as Error).message) } finally { setBusy('') }
  }
  const enqueue = window.frameElement && (parent as Window & {enqueuePrint?: (job: object)=>void}).enqueuePrint
  const queuePlate = async () => {
    if (!enqueue || !estimate?.fits) return
    setBusy('queue')
    try {
      const blob = await generate(plateModel())
      enqueue({kind:'labels',name:'Labels · '+estimate.parts,blob,width:plate.plate_x,depth:plate.plate_y,printer:JSON.stringify(printer)})
    } catch(e) { flash((e as Error).message) } finally { setBusy('') }
  }
  const downloadPlate = async (all = false) => {
    setBusy(all ? 'all' : 'plate')
    try {
      await download(plateModel(all))
    } catch (e) { flash(`Plate export failed: ${(e as Error).message}`) } finally { setBusy('') }
  }

  const downloadOne = async (fmt: '3mf' | 'stl') => {
    if (!selectedId) return
    setBusy(fmt)
    try { await download({ type: 'label', id: selectedId, fmt, ams, surface, plate }) }
    catch (e) { flash(`Export failed: ${(e as Error).message}`) } finally { setBusy('') }
  }

  const importLibrary = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text())
      const incoming: Label[] = Array.isArray(parsed) ? parsed : parsed.labels
      if (!Array.isArray(incoming)) throw new Error('expected a labels array')
      if (!confirm(`Replace the library with ${incoming.length} imported labels?`)) return
      await api.importLibrary(incoming, parsed.defaults)
      await refresh(true)
      flash(`Imported ${incoming.length} labels.`)
    } catch (e) { flash(`Import failed: ${(e as Error).message}`) }
  }

  return (
    // Fixed-height app shell ONLY at lg, where the three columns fit side by side. Below
    // that the columns stack and the page must be free to grow and scroll — pinning it to
    // h-screen there left the editor laid out past the bottom edge with nothing scrollable,
    // i.e. genuinely unreachable (CULL-RULE-10).
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100 lg:h-screen">
      <header className="planner-header border-b border-slate-800">
        <svg width="35" height="35" viewBox="0 0 32 32" fill="none" stroke="#086651" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M3 5h15l12 12-13 13L3 16z"/><circle cx="10" cy="11" r="2.3"/><path d="m13 18 6-6m-3 9 6-6"/></svg>
        <div className="planner-title">
          <h1 className="font-semibold text-lg">Label planner</h1>
          <p className="text-xs text-slate-400">Saved in this browser</p>
        </div>
        <MoreActions>
          <button onClick={() => setBulkOpen(true)}>Paste labels</button>
          <button onClick={() => setAccessoriesOpen(true)}>Socket models</button>
          <hr/>
          <button onClick={backupLibrary}>Back up library</button>
          <small className="block px-3">Back up before switching browsers or devices.</small>
          {enqueue && <button disabled={!estimate?.fits || !!busy} onClick={queuePlate}>Add plate to queue</button>}
          <button onClick={() => fileRef.current?.click()}>Restore library</button>
          <hr/>
          <button disabled={!labels.length || !!busy} onClick={() => downloadPlate(true)}>Download all labels</button>
          <button disabled={!labels.length || !!busy}
            onClick={() => openSlicer([slicerChoice('All labels', 'all-labels', plateModel(true))])}>
            Open all in slicer
          </button>
          <hr/>
          <button disabled={!selectedId || !!busy} onClick={() => downloadOne('3mf')}>Download label 3MF</button>
          {editModel && <button disabled={!selectedId || !!busy} onClick={editLabel}>Edit label in SCAD</button>}
          <button title="Choose an embossed or recessed surface for STL."
            disabled={ams || !selectedId || shown?.surface === 'flush' || !!busy}
            onClick={() => downloadOne('stl')}>Download label STL</button>
          {(ams || shown?.surface === 'flush') && <small className="block px-3">For STL, choose embossed or recessed text.</small>}
          <hr/>
          <button onClick={() => setAboutOpen(true)}>Help</button>
        </MoreActions>
        <input ref={fileRef} type="file" accept="application/json" className="hidden"
          onChange={e => { const f = e.target.files?.[0]; if (f) importLibrary(f); e.target.value = '' }} />
        <div className="plate-actions">
          <button className={btn} disabled={estimating || !!busy || (!selectedId && !estimate?.fits)} onClick={openProject}>Open in slicer</button>
          <button className={btnPrimary} disabled={!estimate?.fits || !!busy} onClick={() => downloadPlate()}>
            {busy ? 'Rendering…' : `Download plate 3MF (${estimate?.parts ?? 0})`}
          </button>
        </div>
      </header>
      {progress!==null && <progress className="w-full h-1 shrink-0" aria-label="Generating labels" value={progress} max={1} />}

      {/* Two columns since editing moved into a dialog. Capped and centred: on an ultrawide
          (3440px) a 1fr column otherwise absorbs every extra pixel and leaves a huge void. */}
      <main className="planner grid w-full flex-1 grid-cols-1 lg:min-h-0 lg:grid-cols-[24rem_1fr]">
        {/* Stacked, the list is capped so it can't push the preview off-screen; as a grid
            column it just fills the row. */}
        <div className="library flex flex-col h-[42vh] border-r border-slate-800 p-4 lg:h-auto lg:min-h-0">
          <h2 className="sr-only">Label library</h2>
          <div className="library-actions">
            <button className={btn} onClick={() => setNewOpen(true)}>+ New label</button>
            <button className={btn} onClick={() => setGridOpen(true)}>Quick edit &amp; defaults</button>
          </div>
          <p className="mb-2 text-xs text-slate-400" id="selection-guide">Select a label to preview it. Check boxes to add labels to the plate.</p>
          <LabelList
            ams={ams}
            labels={labels}
            selectedId={selectedId}
            dirtyId={null}
            checked={checked}
            onSelect={select}
            onOpen={edit}
            onToggle={toggle}
            onToggleAll={(ids, on) => setChecked(prev => {
              const next = new Set(prev)
              for (const id of ids) on ? next.add(id) : next.delete(id)
              return next
            })}
            onQty={setQty}
            onDuplicate={(id) => { const l = labels.find((x) => x.id === id); if (l) addLabel(l) }}
            onDelete={removeLabel}
            onMove={move}
            activeTags={activeTags}
            onTagsChange={setActiveTags}
          />
        </div>

        {/* min-w-0: a 1fr grid track defaults to min-width:auto, so it cannot shrink below
            its content's min-content width. Anything wide in here (a canvas reporting an
            intrinsic size, the plate controls) would otherwise widen the track and push the
            editor column off the right edge of the page. */}
        <div className="flex min-h-0 min-w-0 flex-col">
          {selected && <div className="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-slate-800">
            <div role="group" aria-label="Label preview" className="flex overflow-hidden rounded-lg border border-slate-700">
              {['Single','All'].map((title,i) => <button key={title} aria-pressed={showAll === !!i}
                onClick={() => setShowAll(!!i)}
                className="px-3 py-2 text-sm font-medium aria-pressed:bg-emerald-600 aria-pressed:text-white">{title}</button>)}
            </div>
            {showAll ? <strong>All labels · {labels.reduce((n,l)=>n+l.qty,0)} copies</strong> : <>
            <strong className="truncate">{labelTitle(selected)}</strong>
            <span className="text-xs text-slate-400">{selected.target==='case'?'Rugged case':selected.target==='hf'?'Storehouse':'Gridfinity'} · {surfaceNames[surface ?? selected.surface]}</span>
            {selected.target==='case' && window.frameElement && <button className={btn} disabled={!!busy} onClick={applyCaseLabel}>Apply to case</button>}
            <button className={btn+' ml-auto'} onClick={()=>edit(selected.id)}>Edit label</button></>}
          </div>}
          {/* A real minimum height so the preview stays legible when the layout stacks —
              as a flex child of an auto-height column it otherwise collapsed to ~60px. */}
          <div className="min-h-[20rem] flex-1 lg:min-h-0">
            {showAll && labels.length ? allEstimate?.fits ? <PlateView estimate={allEstimate}/> : <p className="p-4">{allEstimate?.message || "Checking layout…"}</p> : shown ? <Preview label={shown} /> : (
              <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-700 text-slate-500">
                Select or add a label to preview it.
              </div>
            )}
          </div>

          <div className="min-w-0 shrink-0 border-t border-slate-800 p-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs mb-3">
              <label className="font-semibold flex gap-2 items-center">Print surface
                <select value={surface ?? ''} onChange={e=>setSurface((e.target.value || undefined) as Label['surface'] | undefined)}>
                  <option value="">Saved surfaces</option>
                  {Object.entries(surfaceNames).map(([value,name])=><option key={value} value={value}>{name}</option>)}
                </select>
              </label>
              <span className="text-slate-400">{ams?'Face down · Slot 1 white, slots 2–4 markings. Select your printer and check prime tower placement in the slicer.':'Embossed and recessed labels support STL and 3MF. Print flush labels on a separate plate.'}</span>
            </div>
            {printerNotes(printer, ams || !!estimate?.ams || shown?.surface==='flush').map(note => <p key={note} role="status" className="mb-2 text-xs text-amber-400">{note}</p>)}
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <div className="text-[11px] uppercase tracking-wide text-slate-400">Build plate</div>
                <div className="mt-1 flex items-center gap-1 text-sm">
                  {printer ? <span>{printer.name} · {printer.width} × {printer.depth}</span> : <>
                  <input className="w-16 rounded border border-slate-700 bg-slate-800 px-1.5 py-1 text-center" type="number"
                         aria-label="Bed width (mm)" value={plate.plate_x} onChange={(e) => setPlate({ ...savedPlate, plate_x: Number(e.target.value) })} />
                  <span className="text-slate-500">×</span>
                  <input className="w-16 rounded border border-slate-700 bg-slate-800 px-1.5 py-1 text-center" type="number"
                         aria-label="Bed depth (mm)" value={plate.plate_y} onChange={(e) => setPlate({ ...savedPlate, plate_y: Number(e.target.value) })} />
                  </>}
                  <span className="text-slate-500">mm · gap</span>
                  <input className="w-14 rounded border border-slate-700 bg-slate-800 px-1.5 py-1 text-center" type="number" step="0.5"
                         aria-label="Gap (mm)" value={plate.gap} onChange={(e) => setPlate({ ...savedPlate, gap: Number(e.target.value) })} />
                  {window.openPrinters && <button className={btn+' ml-1'} onClick={() => window.openPrinters?.()}>{printer ? 'Change printer' : 'Choose printer'}</button>}
                </div>
              </div>
              <div className="text-sm text-slate-400">
                {estimate ? (
                  estimate.fits
                    ? <>{estimate.parts} parts · {estimate.rows} rows · {estimate.used_y.toFixed(0)}mm deep</>
                    : <span className="text-amber-400">{estimate.message}</span>
                ) : <span className="text-slate-600">{estimating ? 'Checking plate…' : checked.size ? 'Plate unavailable' : 'Nothing selected'}</span>}
              </div>
              <button className={btn+' ml-auto'} disabled={!estimate?.fits} onClick={() => setPlatePreview(true)}>
                Preview checked labels
              </button>
            </div>
          </div>
        </div>

      </main>

      {gridOpen && <LabelGrid labels={labels} drafts={drafts} close={()=>{ setGridOpen(false); setDrafts([]) }} save={rows=>{
        setLabels(rows)
        setGridOpen(false)
        if (drafts.length) {
          setChecked(prev => new Set([...prev, ...drafts.map(l => l.id)]))
          setSelectedId(drafts[0].id)
          setDrafts([])
        }
        flash('Saved labels and defaults.')
      }}/>}

      {newOpen && (
        <LabelDialog
          mode="create"
          initial={drafts[0] ?? withDefaults(api.defaults())}
          meta={meta}
          knownTags={knownTags}
          onCancel={() => { setNewOpen(false); setDrafts([]) }}
          onSubmit={async (l) => {
            const created = await api.create(l)
            setLabels((prev) => [...prev, created])
            setChecked((prev) => new Set(prev).add(created.id))
            setSelectedId(created.id)
            setNewOpen(false)
            setDrafts([])
            flash(`Added "${labelTitle(created)}".`)
          }}
        />
      )}

      {bulkOpen && (
        <BulkPasteDialog
          meta={meta}
          knownTags={knownTags}
          onCancel={() => setBulkOpen(false)}
          onDone={(created) => {
            setLabels((prev) => [...prev, ...created])
            setChecked((prev) => {
              const next = new Set(prev)
              created.forEach((l) => next.add(l.id))
              return next
            })
            if (created.length) setSelectedId(created[0].id)
            setBulkOpen(false)
            flash(`Added ${created.length} label${created.length === 1 ? '' : 's'}.`)
          }}
        />
      )}

      {editing && (
        <LabelDialog
          mode="edit"
          initial={editing}
          meta={meta}
          knownTags={knownTags}
          onCancel={() => setEditing(null)}
          onSubmit={saveEdited}
          onDelete={async (l) => { await removeLabel(l.id) }}
        />
      )}

      {platePreview && estimate?.fits && (
        <PlatePreview estimate={estimate} onClose={() => setPlatePreview(false)} />
      )}

      {aboutOpen && (
        <AboutDialog onClose={() => {
          localStorage.setItem('cullenect.seen-intro', '1')
          setAboutOpen(false)
        }} />
      )}
      {accessoriesOpen && <AccessoriesDialog onClose={() => setAccessoriesOpen(false)} />}

      {toast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 rounded-lg bg-slate-800 px-4 py-2 text-sm text-slate-100 shadow-lg ring-1 ring-slate-700">
          {toast}
        </div>
      )}
    </div>
  )
}

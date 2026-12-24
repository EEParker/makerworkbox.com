import { labelWidthMm, type Label } from '../types'

export function BinTarget({ label, onChange }: { label: Label; onChange: (value: Label) => void }) {
  if (label.target === 'case') return <p>Rugged case · Slide-in nameplate · {label.nameplate!.width} × {label.nameplate!.height} × 2 mm</p>
  return <fieldset className="space-y-2">
    <legend className="text-xs font-semibold">Bin system</legend>
    <div className="flex gap-2">
      {(['gridfinity', 'hf'] as const).map(target =>
        <button key={target} type="button" aria-pressed={label.target === target}
          className="flex-1 rounded-md border border-slate-700 px-2 py-2 text-sm aria-pressed:bg-emerald-600 aria-pressed:text-white"
          onClick={() => label.target !== target && onChange({ ...label, target })}>
          {target === 'hf' ? 'Harbor Freight' : 'Gridfinity'}
        </button>)}
    </div>
    <p className="text-xs text-slate-400">
      {label.target === 'hf' ? 'For Storehouse cases 93928 and 93927. Match the snap label width.' : 'Match the socket width on the label shelf.'}
      {' '}Cullenect V2 · {labelWidthMm(label).toFixed(1)} × 11 mm
    </p>
    {label.width_u === 1 && <label className="flex items-center gap-2 text-sm text-slate-300">
      <input type="checkbox" checked={label.backward_compatible}
        onChange={e => onChange({ ...label, backward_compatible: e.target.checked })} />
      Underside grooves (V1 compatible)
    </label>}
  </fieldset>
}

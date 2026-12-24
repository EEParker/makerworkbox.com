import { useRef } from 'react'
import { useDialog } from '../useDialog'

export function AboutDialog({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDivElement>(null)
  useDialog(dialogRef, onClose)
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4" role="dialog" aria-modal="true" aria-labelledby="help-title">
      <div ref={dialogRef} className="my-auto max-w-lg rounded-xl bg-slate-900 p-6 shadow-xl space-y-4 text-sm leading-relaxed">
        <h2 id="help-title" className="text-lg font-semibold">Print snap-in labels</h2>
        <p>Choose a Gridfinity or Harbor Freight bin. Match the Cullenect socket width shown in the bin designer. A 1U label measures 36 × 11 mm.</p>
        <p>Select a row to preview one label. Check rows and set quantities to build a plate. Paste labels to create several designs at once.</p>
        <p>Choose Flush to export a white body with flush text and icons in up to three colors. This overrides the saved surface for 3MF downloads. Open the project in Bambu Studio and check the printer, plate and filament assignments.</p>
        <p>For a single material, save a embossed or recessed surface and download the STL.</p>
        <p>Labels and bed settings stay in this browser. Use Back up library to move labels between devices. The bundled fonts cover Latin text. Check the preview for missing characters and substituted font weights.</p>
        <p><a href="./licenses.txt" target="_blank" rel="noopener" className="underline">Credits and software licenses</a></p>
        <button className="rounded-md bg-emerald-600 px-4 py-2 text-white" onClick={onClose}>Close help</button>
      </div>
    </div>
  )
}

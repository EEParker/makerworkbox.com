import { useEffect, useRef, useState, type ReactNode } from 'react'

export function MoreActions({children}: {children: ReactNode}) {
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  function close() {
    setOpen(false)
    trigger.current?.focus({preventScroll:true})
  }
  return <div className="more-actions" ref={root}
    onBlur={e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}
    onKeyDown={e => {
      if (!open) return
      if (e.key === 'Escape') { e.preventDefault(); close(); return }
      if (!['ArrowDown','ArrowUp','Home','End'].includes(e.key)) return
      const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('#label-actions button:enabled'))
      const i = items.indexOf(e.target as HTMLButtonElement)
      e.preventDefault()
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 :
        e.key === 'ArrowDown' ? (i + 1) % items.length : i <= 0 ? items.length - 1 : i - 1
      items[next]?.focus()
    }}>
    <button ref={trigger} className="rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm text-slate-200"
      aria-expanded={open} aria-controls="label-actions" onClick={()=>setOpen(!open)}>
      More <span aria-hidden="true">⌄</span>
    </button>
    <div id="label-actions" role="group" aria-label="More label actions" hidden={!open}
      onClickCapture={e => { if ((e.target as Element).closest('button:enabled')) close() }}>
      {children}
    </div>
  </div>
}

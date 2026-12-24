import { useState } from 'react'
import { createPortal } from 'react-dom'
import { SectionTitle } from './ui'

type Save = (ids: number[]) => void | Promise<void>

/** Whether a screen's lists can be rearranged right now, and the last move, to undo it. */
export interface Reordering {
  on: boolean
  /** Goes up with each undo. */
  undone: number
  moved: (save: Save, before: number[]) => void
}

/** Lists stay locked until Reorder is tapped, so scrolling never moves a row. Leaving the screen locks them again. */
export function useReordering() {
  const [on, setOn] = useState(false)
  const [last, setLast] = useState<{ save: Save; before: number[] } | null>(null)
  const [undone, setUndone] = useState(0)
  const turn = (next: boolean) => {
    setOn(next)
    setLast(null)
  }
  const undo = async () => {
    if (!last) return
    setLast(null)
    await last.save(last.before)
    setUndone((n) => n + 1)
  }
  return { on, undone, moved: (save: Save, before: number[]) => setLast({ save, before }), turn, undo, canUndo: !!last }
}

const textBtn = 'h-10 rounded-full px-5 text-sm font-semibold'

/** The title over a list, with Reorder. While it's being rearranged, a bar floats at the bottom (over the menu) with Undo and Done. */
export function ReorderTitle({ title, mode, show }: { title: string; mode: ReturnType<typeof useReordering>; /** Whether there's anything to rearrange. */ show: boolean }) {
  return (
    <>
      <SectionTitle action={show && !mode.on && <button onClick={() => mode.turn(true)} className="-my-2 -mr-1 px-2 py-2 text-sm font-medium text-accent">Reorder</button>}>{title}</SectionTitle>
      {mode.on &&
        createPortal(
          <div className="reorder-bar pointer-events-none fixed inset-x-0 bottom-0 z-40 mx-auto max-w-lg px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
            <div role="toolbar" aria-label="Reorder" className="glass-float pointer-events-auto flex h-14 animate-[bar-in_0.25s_cubic-bezier(0.2,0.8,0.2,1)] items-center gap-1 rounded-full pl-5 pr-2 ring-1 ring-slate-900/10 dark:ring-white/15">
              <p className="flex-1 text-sm font-semibold">Drag to reorder</p>
              {mode.canUndo && <button onClick={() => mode.undo().catch(console.error)} className={`${textBtn} text-accent`}>Undo</button>}
              <button onClick={() => mode.turn(false)} className={`${textBtn} bg-primary text-white`}>Done</button>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}

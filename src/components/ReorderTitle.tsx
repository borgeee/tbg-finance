import { useState } from 'react'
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

const textBtn = 'rounded-lg px-3 py-1.5 text-sm font-semibold'

/** The title over a list, with Reorder, then Undo and Done while it's being rearranged (kept in view under the header). */
export function ReorderTitle({ title, mode, show }: { title: string; mode: ReturnType<typeof useReordering>; /** Whether there's anything to rearrange. */ show: boolean }) {
  if (mode.on)
    return (
      <div className="glass-sheet sticky top-[calc(max(env(safe-area-inset-top),1rem)+3.4rem)] z-10 mb-2 flex items-center gap-1 rounded-xl py-1.5 pl-3 pr-1.5 ring-1 ring-white/60 dark:ring-white/10">
        <h2 className="flex-1 text-sm font-semibold">Drag to reorder</h2>
        {mode.canUndo && <button onClick={() => mode.undo().catch(console.error)} className={`${textBtn} text-accent`}>Undo</button>}
        <button onClick={() => mode.turn(false)} className={`${textBtn} bg-primary text-white`}>Done</button>
      </div>
    )
  return (
    <SectionTitle action={show && <button onClick={() => mode.turn(true)} className="-my-2 -mr-1 px-2 py-2 text-sm font-medium text-accent">Reorder</button>}>{title}</SectionTitle>
  )
}

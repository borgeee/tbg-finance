import { type ReactNode, useEffect, useRef, useState } from 'react'
import { GripVertical } from 'lucide-react'
import type { Reordering } from './ReorderTitle'

interface Drag {
  id: number
  from: number
  to: number
  dy: number
}

/**
 * A list you can rearrange, while `mode` is on, by dragging the grip on the left of each row (mouse or finger).
 * Until then there are no grips; while it's on, only the grips work. `onReorder` gets the ids in their new order.
 */
export function SortableList<T extends { id: number }>({ items, mode, onReorder, children, label, inner = false }: {
  items: T[]
  mode: Reordering
  onReorder: (ids: number[]) => void | Promise<void>
  children: (item: T) => ReactNode
  /** Used for the grip's accessible name, e.g. "Groceries". */
  label: (item: T) => string
  /** Inside another list's row: set in a little. */
  inner?: boolean
}) {
  const [drag, setDrag] = useState<Drag | null>(null)
  // After a drop, show the new order straight away while the database catches up.
  const [pending, setPending] = useState<number[] | null>(null)
  const rows = useRef(new Map<number, HTMLElement>())
  const start = useRef({ y: 0, mids: [] as number[], height: 0 })

  const ids = items.map((i) => i.id).join(',')
  useEffect(() => setPending(null), [ids, mode.undone])
  const ordered = pending ? (pending.map((id) => items.find((i) => i.id === id)).filter(Boolean) as T[]) : items
  const list = ordered.length === items.length ? ordered : items

  const move = (from: number, to: number) => {
    const next = list.map((i) => i.id)
    const [m] = next.splice(from, 1)
    next.splice(to, 0, m)
    return next
  }
  const commit = (next: number[]) => {
    mode.moved(onReorder, list.map((i) => i.id))
    setPending(next)
    Promise.resolve(onReorder(next)).catch(console.error)
  }

  const down = (e: React.PointerEvent, index: number, id: number) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const els = list.map((i) => rows.current.get(i.id)!)
    start.current = {
      y: e.clientY + scrollY,
      mids: els.map((el) => {
        const r = el.getBoundingClientRect()
        return r.top + scrollY + r.height / 2
      }),
      height: els[index].getBoundingClientRect().height,
    }
    setDrag({ id, from: index, to: index, dy: 0 })
    navigator.vibrate?.(10)
  }
  /** Where the row would land with the pointer at `clientY`. */
  const target = (d: Drag, clientY: number) => {
    const dy = clientY + scrollY - start.current.y
    const centre = start.current.mids[d.from] + dy
    return { dy, to: start.current.mids.filter((m, i) => i !== d.from && m < centre).length }
  }
  const moveTo = (e: React.PointerEvent) => {
    if (!drag) return
    // Scroll the page when dragging near the top or bottom edge.
    if (e.clientY < 90) scrollBy(0, -10)
    else if (e.clientY > innerHeight - 140) scrollBy(0, 10)
    setDrag({ ...drag, ...target(drag, e.clientY) })
  }
  const up = (e: React.PointerEvent) => {
    if (!drag) return
    // Use where the pointer was let go, not just its last move.
    const { to } = e.type === 'pointercancel' ? drag : target(drag, e.clientY)
    if (to !== drag.from) commit(move(drag.from, to))
    setDrag(null)
  }
  const key = (e: React.KeyboardEvent, index: number) => {
    const to = e.key === 'ArrowUp' ? index - 1 : e.key === 'ArrowDown' ? index + 1 : -1
    if (to < 0 || to >= list.length) return
    e.preventDefault()
    commit(move(index, to))
  }

  return (
    <>
      {list.map((item, i) => {
        let shift = 0
        if (drag && item.id !== drag.id) {
          if (drag.from < drag.to && i > drag.from && i <= drag.to) shift = -start.current.height
          if (drag.from > drag.to && i >= drag.to && i < drag.from) shift = start.current.height
        }
        const dragging = drag?.id === item.id
        return (
          <div
            key={item.id}
            ref={(el) => {
              if (el) rows.current.set(item.id, el)
              else rows.current.delete(item.id)
            }}
            style={{ transform: `translateY(${dragging ? drag.dy : shift}px)` }}
            className={`relative flex items-center ${dragging ? 'z-10 bg-white shadow-lg ring-1 ring-slate-900/5 dark:bg-slate-800' : drag ? 'transition-transform duration-150' : ''}`}
          >
            {mode.on && <button
              type="button"
              aria-label={`Move ${label(item)}. Drag, or use the arrow keys.`}
              onPointerDown={(e) => down(e, i, item.id)}
              onPointerMove={moveTo}
              onPointerUp={up}
              onPointerCancel={up}
              onKeyDown={(e) => key(e, i)}
              onClick={(e) => e.preventDefault()}
              className={`pointer-events-auto flex shrink-0 touch-none items-start self-stretch pl-3 pr-2 pt-[0.95rem] text-slate-400 ${dragging ? 'cursor-grabbing text-accent' : 'cursor-grab hover:text-slate-600 dark:hover:text-slate-300'}`}
            >
              <GripVertical size={20} />
            </button>}
            <div className={`min-w-0 flex-1 ${mode.on ? 'pointer-events-none' : inner ? 'pl-8' : 'pl-3'}`}>{children(item)}</div>
          </div>
        )
      })}
    </>
  )
}

import { useEffect, useRef, type ReactNode } from 'react'
import { Delete } from 'lucide-react'

/** Dots plus a phone-style keypad. Also accepts a hardware keyboard (digits, Backspace, Enter). */
export function PinPad({ value, onChange, maxLength, onSubmit, disabled, extraKey, error }: {
  value: string
  onChange: (v: string) => void
  maxLength: number
  onSubmit?: (value: string) => void
  disabled?: boolean
  /** Bottom-left key, e.g. "Forgot?" or "OK". */
  extraKey?: ReactNode
  error?: string
}) {
  // Track the latest value in a ref so fast taps/keystrokes between renders aren't lost.
  const current = useRef(value)
  current.current = value
  const update = (v: string) => {
    current.current = v
    onChange(v)
  }
  const press = (d: string) => {
    if (!disabled && current.current.length < maxLength) update(current.current + d)
  }
  const back = () => {
    if (!disabled) update(current.current.slice(0, -1))
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return
      // preventDefault stops Enter/Space from also clicking whatever button still has focus.
      if (/^\d$/.test(e.key)) e.preventDefault(), press(e.key)
      else if (e.key === 'Backspace') e.preventDefault(), back()
      else if (e.key === 'Enter') e.preventDefault(), onSubmit?.(current.current)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const key = 'grid size-[4.5rem] place-items-center rounded-full text-2xl font-medium transition active:scale-95 disabled:opacity-40'
  return (
    <div className="flex flex-col items-center">
      <div className={`flex h-6 items-center gap-3 ${error ? 'animate-[shake_.3s]' : ''}`} aria-label={`${value.length} of ${maxLength} digits entered`}>
        {Array.from({ length: maxLength }, (_, i) => (
          <span key={i} className={`size-3.5 rounded-full border-2 ${i < value.length ? 'border-emerald-600 bg-emerald-600 dark:border-emerald-400 dark:bg-emerald-400' : 'border-slate-300 dark:border-slate-600'}`} />
        ))}
      </div>
      <p role="alert" className="mt-3 h-5 text-sm font-medium text-rose-600 dark:text-rose-400">{error}</p>
      <div className="mt-4 grid grid-cols-3 gap-x-6 gap-y-4">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} type="button" disabled={disabled} onClick={() => press(d)} className={`${key} bg-white shadow-sm ring-1 ring-slate-900/5 dark:bg-slate-900 dark:ring-white/10`}>{d}</button>
        ))}
        <div className="grid size-[4.5rem] place-items-center">{extraKey}</div>
        <button type="button" disabled={disabled} onClick={() => press('0')} className={`${key} bg-white shadow-sm ring-1 ring-slate-900/5 dark:bg-slate-900 dark:ring-white/10`}>0</button>
        <button type="button" aria-label="Delete digit" disabled={disabled || !value} onClick={back} className={`${key} text-slate-500`}>
          <Delete size={26} />
        </button>
      </div>
    </div>
  )
}

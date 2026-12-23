import { ask } from '../lib/ask'
import { useEffect, useState } from 'react'
import { Lock } from 'lucide-react'
import { resetSync } from '../lib/sync'
import { db } from '../lib/db'
import { lockoutRemaining, removePin, verifyPin } from '../lib/lock'
import { PinPad } from './PinPad'
import { Sheet, btnDanger, btnSecondary } from './ui'

export function LockScreen({ length, onUnlock }: { length: number; onUnlock: () => void }) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [checking, setChecking] = useState(false)
  const [wait, setWait] = useState(lockoutRemaining())
  const [forgot, setForgot] = useState(false)

  useEffect(() => {
    if (wait <= 0) return
    const t = setInterval(() => setWait(lockoutRemaining()), 1000)
    return () => clearInterval(t)
  }, [wait])

  useEffect(() => {
    if (pin.length !== length) return
    setChecking(true)
    verifyPin(pin).then((ok) => {
      setChecking(false)
      if (ok) return onUnlock()
      setPin('')
      const w = lockoutRemaining()
      setWait(w)
      setError(w > 0 ? 'Too many tries.' : 'Wrong PIN, try again.')
    })
  }, [pin, length, onUnlock])

  const eraseEverything = async () => {
    if (!(await ask({ title: 'Erase all data?', text: 'This erases ALL data in TBG Finance on this phone and removes the PIN. This cannot be undone.', yes: 'Erase' }))) return
    await db.delete()
    removePin()
    resetSync()
    location.reload()
  }

  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center px-6">
      <span className="mb-4 grid size-14 place-items-center rounded-2xl bg-primary text-white shadow-lg shadow-slate-900/25">
        <Lock size={26} />
      </span>
      <h1 className="text-xl font-semibold">TBG Finance is locked</h1>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{wait > 0 ? `Try again in ${Math.ceil(wait / 1000)}s` : 'Enter your PIN'}</p>
      <div className="mt-8">
        <PinPad
          value={pin}
          onChange={(v) => (setPin(v), setError(''))}
          maxLength={length}
          disabled={checking || wait > 0}
          error={error}
          extraKey={<button onClick={() => setForgot(true)} className="text-sm font-medium text-accent">Forgot?</button>}
        />
      </div>
      <Sheet open={forgot} onClose={() => setForgot(false)} title="Forgot your PIN?">
        <div className="space-y-4 text-sm">
          <p>For your privacy, there's no way to recover the PIN. The only way back in is to erase everything in the app on this phone.</p>
          <p>If you have a backup file, you can restore it afterwards in <b>Settings → Backup &amp; import</b>.</p>
          <div className="flex gap-2">
            <button onClick={() => setForgot(false)} className={`${btnSecondary} flex-1`}>Keep trying</button>
            <button onClick={eraseEverything} className={`${btnDanger} flex-1 ring-1 ring-rose-200 dark:ring-rose-900`}>Erase all data</button>
          </div>
        </div>
      </Sheet>
    </div>
  )
}

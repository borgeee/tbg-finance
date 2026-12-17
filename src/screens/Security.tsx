import { useEffect, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { PinPad } from '../components/PinPad'
import { Card, Header, SectionTitle, Sheet, btnDanger, btnPrimary, btnSecondary, inputCls } from '../components/ui'
import { getLock, removePin, setLockAfter, setPin, useLockSetting, verifyPin } from '../lib/lock'
import { showToast } from '../lib/toast'

type Step = { kind: 'verify'; then: 'change' | 'remove' } | { kind: 'new' } | { kind: 'confirm'; first: string }

const LOCK_AFTER = [
  { value: 0, label: 'Immediately' },
  { value: 60, label: 'After 1 minute' },
  { value: 300, label: 'After 5 minutes' },
  { value: 900, label: 'After 15 minutes' },
]

export default function Security() {
  useLockSetting() // re-render when the PIN changes
  const lock = getLock()
  const [step, setStep] = useState<Step | null>(null)

  return (
    <>
      <Header title="App lock" back="/settings" />
      <div className="space-y-5 px-4">
        <Card className="p-4">
          <div className="flex items-start gap-3">
            <ShieldCheck size={22} className={`mt-0.5 shrink-0 ${lock ? 'text-emerald-600' : 'text-slate-400'}`} />
            <div className="text-sm">
              <p className="font-semibold">{lock ? 'PIN lock is on' : 'PIN lock is off'}</p>
              <p className="mt-1 text-slate-500 dark:text-slate-400">
                A PIN stops other people who pick up your phone from opening your finances. It's a privacy screen: it doesn't encrypt the data, and there's no way to recover a forgotten PIN without erasing the app's data.
              </p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {lock ? (
              <>
                <button onClick={() => setStep({ kind: 'verify', then: 'change' })} className={`${btnSecondary} flex-1`}>Change PIN</button>
                <button onClick={() => setStep({ kind: 'verify', then: 'remove' })} className={`${btnDanger} flex-1`}>Turn off</button>
              </>
            ) : (
              <button onClick={() => setStep({ kind: 'new' })} className={`${btnPrimary} w-full`}>Set up a PIN</button>
            )}
          </div>
        </Card>

        {lock && (
          <div>
            <SectionTitle>Lock again</SectionTitle>
            <Card className="p-4">
              <label htmlFor="lock-after" className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">When you leave the app</label>
              <select id="lock-after" value={lock.after} onChange={(e) => setLockAfter(Number(e.target.value))} className={inputCls}>
                {LOCK_AFTER.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">The app always asks for the PIN when it's opened fresh.</p>
            </Card>
          </div>
        )}
      </div>

      <Sheet open={!!step} onClose={() => setStep(null)} title={step?.kind === 'verify' ? 'Enter your current PIN' : step?.kind === 'confirm' ? 'Enter the PIN again' : 'Choose a 4–6 digit PIN'}>
        {step && <PinFlow key={JSON.stringify(step)} step={step} length={lock?.length ?? 6} setStep={setStep} />}
      </Sheet>
    </>
  )
}

function PinFlow({ step, length, setStep }: { step: Step; length: number; setStep: (s: Step | null) => void }) {
  const [pin, setPinValue] = useState('')
  const [error, setError] = useState('')
  const max = step.kind === 'verify' ? length : step.kind === 'confirm' ? step.first.length : 6

  const submit = async (value = pin) => {
    if (step.kind === 'new') {
      if (value.length < 4) return setError('Use at least 4 digits.')
      return setStep({ kind: 'confirm', first: value })
    }
    if (step.kind === 'confirm') {
      if (value !== step.first) return setPinValue(''), setError("PINs didn't match. Try again.")
      await setPin(value)
      showToast('PIN lock is on.', 'success')
      return setStep(null)
    }
    if (!(await verifyPin(value))) return setPinValue(''), setError('Wrong PIN.')
    if (step.then === 'remove') {
      removePin()
      showToast('PIN lock is off.', 'info')
      return setStep(null)
    }
    setStep({ kind: 'new' })
  }

  // Auto-continue once the known length is reached; a new PIN needs "Next" because its length is your choice.
  useEffect(() => {
    if (step.kind !== 'new' && pin.length === max) submit(pin)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin])

  return (
    <div className="pb-2">
      <PinPad
        value={pin}
        onChange={(v) => (setPinValue(v), setError(''))}
        maxLength={max}
        error={error}
        onSubmit={(v) => submit(v)}
        extraKey={step.kind === 'new' && <button onClick={() => submit()} disabled={pin.length < 4} className="text-sm font-semibold text-emerald-600 disabled:opacity-40 dark:text-emerald-400">Next</button>}
      />
      {getLock() === null && step.kind === 'new' && <p className="mt-4 text-center text-xs text-slate-500 dark:text-slate-400">Pick something you won't forget. It can't be recovered.</p>}
    </div>
  )
}

import { useSyncExternalStore } from 'react'

const KEY = 'tbg.currency'
const listeners = new Set<() => void>()

const REGION_CURRENCY: Record<string, string> = {
  US: 'USD', GB: 'GBP', AU: 'AUD', CA: 'CAD', NZ: 'NZD', IE: 'EUR', DE: 'EUR', FR: 'EUR', ES: 'EUR',
  IT: 'EUR', NL: 'EUR', BE: 'EUR', PT: 'EUR', IN: 'INR', SG: 'SGD', MY: 'MYR', PH: 'PHP', ID: 'IDR',
  TH: 'THB', VN: 'VND', JP: 'JPY', KR: 'KRW', CN: 'CNY', HK: 'HKD', ZA: 'ZAR', NG: 'NGN', KE: 'KES',
  GH: 'GHS', AE: 'AED', SA: 'SAR', BR: 'BRL', MX: 'MXN', CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK',
}

function guessCurrency() {
  try {
    const region = new Intl.Locale(navigator.language).maximize().region
    return (region && REGION_CURRENCY[region]) || 'USD'
  } catch {
    return 'USD'
  }
}

export const getCurrency = () => localStorage.getItem(KEY) || guessCurrency()

export function setCurrency(code: string) {
  localStorage.setItem(KEY, code)
  listeners.forEach((l) => l())
}

export function useCurrency() {
  return useSyncExternalStore((cb) => {
    listeners.add(cb)
    return () => {
      listeners.delete(cb)
    }
  }, getCurrency)
}

export function currencyOptions() {
  const codes: string[] =
    typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('currency') : Object.values(REGION_CURRENCY)
  const names = new Intl.DisplayNames(undefined, { type: 'currency' })
  return [...new Set(codes)].map((code) => ({ code, name: names.of(code) ?? code }))
}

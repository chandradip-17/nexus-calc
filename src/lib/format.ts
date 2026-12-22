import { group } from '../engine/group.ts'
import { useSettings } from './store.ts'

const INDIAN = new Set(['INR', 'NPR', 'PKR', 'BDT', 'LKR'])
export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'SGD', 'CHF', 'CNY', 'BRL', 'ZAR', 'MXN', 'KRW']
export const localeOf = (currency: string) => (INDIAN.has(currency) ? 'en-IN' : 'en-US')

export function money(n: number, currency: string, whole = false): string {
  if (Math.abs(n) >= 1e15) return `${new Intl.NumberFormat(localeOf(currency), { style: 'currency', currency, notation: 'scientific', maximumFractionDigits: 4 }).format(n)}`
  const f = new Intl.NumberFormat(localeOf(currency), { style: 'currency', currency, ...(whole ? { maximumFractionDigits: 0 } : {}) })
  return f.format(Object.is(n, -0) ? 0 : n)
}
export function compactMoney(n: number, currency: string): string {
  return new Intl.NumberFormat(localeOf(currency), { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(n)
}
export const useMoney = () => { const c = useSettings((s) => s.currency); return { currency: c, fmt: (n: number, whole?: boolean) => money(n, c, whole), compact: (n: number) => compactMoney(n, c) } }

/** Digit grouping for display only. The stored value is never touched. */
export function useGroup() {
  const { grouping, currency } = useSettings()
  return (text: string) => (grouping === 'none' ? text : group(text, grouping === 'indian' ? 'en-IN' : grouping === 'western' ? 'en-US' : localeOf(currency)))
}
export const plain = (x: number, d = 6) => String(Number(x.toPrecision(d)))

export async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true } catch { return false }
}
export function download(name: string, data: Blob | string, type = 'text/plain') {
  const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type }) : data)
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

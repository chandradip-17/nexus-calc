import { useEffect, useState, useSyncExternalStore } from 'react'
import { useSettings } from './store.ts'

export function useOnline() {
  return useSyncExternalStore((f) => { addEventListener('online', f); addEventListener('offline', f); return () => { removeEventListener('online', f); removeEventListener('offline', f) } }, () => navigator.onLine, () => true)
}
export function useMedia(q: string) {
  return useSyncExternalStore((f) => { const m = matchMedia(q); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, () => matchMedia(q).matches, () => false)
}
export function useTheme() {
  const theme = useSettings((s) => s.theme)
  const light = useMedia('(prefers-color-scheme: light)')
  const actual = theme === 'system' ? (light ? 'light' : 'dark') : theme
  useEffect(() => {
    document.documentElement.dataset.theme = actual
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim())
  }, [actual])
  return actual
}
export function useTitle(t: string) { useEffect(() => { document.title = t ? `${t} | NEXUS CALC` : 'NEXUS CALC' }, [t]) }
export function useSize<T extends HTMLElement>() {
  const [el, ref] = useState<T | null>(null)
  const [size, set] = useState({ w: 0, h: 0 })
  useEffect(() => {
    if (!el) return
    const o = new ResizeObserver(([e]) => set({ w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) }))
    o.observe(el)
    return () => o.disconnect()
  }, [el])
  return [ref, size, el] as const
}

/* --------------------------------------------------------------- AI status */
export interface AiInfo { provider: string; model: string }
let ai: AiInfo | null | undefined
const subs = new Set<() => void>()
export async function refreshAi() {
  try { const r = await fetch('/api/health', { signal: AbortSignal.timeout(6000) }); ai = r.ok ? ((await r.json()) as { ai: AiInfo | null }).ai : null } catch { ai = null }
  subs.forEach((f) => f())
}
/** undefined while checking, null when only the built-in engine is available. */
export const useAi = () => {
  useEffect(() => { if (ai === undefined) void refreshAi() }, [])
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => ai)
}

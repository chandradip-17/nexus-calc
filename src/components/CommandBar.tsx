import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bot, Calculator, ChartSpline, CornerDownLeft, Keyboard, MoonStar, Search, Sun } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { evaluate } from '../engine/core.ts'
import { FORMULAS } from '../engine/formulas.ts'
import { ALL } from '../lib/nav.ts'
import { useMemory, useSettings } from '../lib/store.ts'
import { useGroup } from '../lib/format.ts'
import { cx, Dialog, Kbd } from './ui.tsx'

interface Item { id: string; icon: LucideIcon; label: string; detail?: string; run: () => void }
export function CommandBar({ open, onClose, onShortcuts }: { open: boolean; onClose: () => void; onShortcuts: () => void }) {
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const go = useNavigate()
  const { theme, angle, set } = useSettings()
  const vars = useMemory((s) => s.vars)
  const g = useGroup()
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (open) { setQ(''); setI(0); requestAnimationFrame(() => input.current?.focus()) } }, [open])
  const items = useMemo<Item[]>(() => {
    const s = q.trim().toLowerCase()
    const out: Item[] = []
    if (/\d|pi|π/.test(s) && !/=/.test(s)) try { const r = evaluate(q, { angle, vars }); out.push({ id: 'calc', icon: Calculator, label: `${q.trim()} = ${g(r.text)}`, detail: 'Open in the calculator', run: () => go(`/calculator?e=${encodeURIComponent(q.trim())}`) }) } catch { /* not a calculation yet */ }
    if (/^y\s*=/.test(s)) out.push({ id: 'plot', icon: ChartSpline, label: `Plot ${q.trim()}`, run: () => go(`/graph?f=${encodeURIComponent(q.trim())}`) })
    const words = s.split(/\s+/).filter(Boolean)
    const hit = (t: string) => words.every((w) => t.toLowerCase().includes(w))
    out.push(...ALL.filter((n) => hit(`${n.name} ${n.about}`)).map((n) => ({ id: n.to, icon: n.icon, label: n.name, detail: n.about, run: () => go(n.to) })))
    const dark = theme === 'dark'
    if (hit('theme dark light mode switch')) out.push({ id: 'theme', icon: dark ? Sun : MoonStar, label: `Switch to ${dark ? 'light' : 'dark'} theme`, run: () => set({ theme: dark ? 'light' : 'dark' }) })
    if (hit('angle degrees radians')) out.push({ id: 'angle', icon: Calculator, label: `Switch angles to ${angle === 'deg' ? 'radians' : 'degrees'}`, run: () => set({ angle: angle === 'deg' ? 'rad' : 'deg' }) })
    if (hit('keyboard shortcuts help')) out.push({ id: 'keys', icon: Keyboard, label: 'Keyboard shortcuts', run: onShortcuts })
    if (s.length > 1) out.push(...FORMULAS.filter((f) => hit(`${f.name} ${f.tags.join(' ')}`)).slice(0, 5).map((f) => ({ id: f.id, icon: Search, label: f.name, detail: `Formula in ${f.topic.toLowerCase()}`, run: () => go(`/learn/${f.id}`) })))
    if (s.length > 2) out.push({ id: 'ask', icon: Bot, label: `Ask NEXUS: ${q.trim()}`, run: () => go(`/assistant?q=${encodeURIComponent(q.trim())}`) })
    return out
  }, [q, theme, angle, vars])
  const at = Math.min(i, items.length - 1)
  const pick = (k: number) => { const it = items[k]; if (it) { onClose(); it.run() } }
  return (
    <Dialog open={open} onClose={onClose} title="Command bar" bare>
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search size={18} className="text-faint" aria-hidden />
        <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setI(0) }} role="combobox" aria-expanded aria-controls="cmd-list" aria-activedescendant={items[at] ? `cmd-${items[at].id}` : undefined} aria-label="Search pages, formulas, or type a calculation" placeholder="Search, or type a calculation" autoComplete="off" spellCheck={false} className="h-14 min-w-0 flex-1 bg-transparent outline-none placeholder:text-faint"
          onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setI((at + 1) % items.length) } else if (e.key === 'ArrowUp') { e.preventDefault(); setI((at - 1 + items.length) % items.length) } else if (e.key === 'Enter') { e.preventDefault(); pick(at) } }} />
        <Kbd>Esc</Kbd>
      </div>
      <ul id="cmd-list" role="listbox" aria-label="Results" className="max-h-[50vh] overflow-y-auto p-2">
        {items.map((it, k) => (
          <li key={it.id} id={`cmd-${it.id}`} role="option" aria-selected={k === at} ref={(el) => { if (k === at) el?.scrollIntoView({ block: 'nearest' }) }} onPointerMove={() => setI(k)} onClick={() => pick(k)} className={cx('flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2', k === at && 'bg-blue-soft')}>
            <it.icon size={17} className={k === at ? 'text-blue-text' : 'text-faint'} aria-hidden /><span className="min-w-0 truncate">{it.label}</span>{it.detail && <span className="ml-auto hidden truncate pl-4 text-sm text-muted sm:block">{it.detail}</span>}{k === at && <CornerDownLeft size={15} className="shrink-0 text-muted max-sm:ml-auto" aria-hidden />}
          </li>
        ))}
        {!items.length && <li className="px-3 py-6 text-center text-muted">Nothing matches that yet.</li>}
      </ul>
    </Dialog>
  )
}

import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Ellipsis, Keyboard, MoonStar, Search, Sun, WifiOff } from 'lucide-react'
import { ALL, MOD, NAV } from '../lib/nav.ts'
import type { NavItem } from '../lib/nav.ts'
import { useOnline, useTheme } from '../lib/hooks.ts'
import { useSettings } from '../lib/store.ts'
import { ErrorBoundary } from './ErrorBoundary.tsx'
import { Logo } from './Logo.tsx'
import { cx, Dialog, IconButton, Kbd, Loading } from './ui.tsx'

// Overlays load on first use, so the engine does not hold up the first paint.
const CommandBar = lazy(() => import('./CommandBar.tsx').then((m) => ({ default: m.CommandBar })))
const Shortcuts = lazy(() => import('./Guides.tsx').then((m) => ({ default: m.Shortcuts })))
const Onboarding = lazy(() => import('./Guides.tsx').then((m) => ({ default: m.Onboarding })))

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

export function Shell() {
  const [cmd, setCmd] = useState(false)
  const [keys, setKeys] = useState(false)
  const [more, setMore] = useState(false)
  const { pathname } = useLocation()
  const go = useNavigate()
  const theme = useTheme()
  const set = useSettings((s) => s.set)
  const online = useOnline()
  const onboarded = useSettings((s) => s.onboarded)
  const used = useRef({ cmd: false, keys: false })
  used.current.cmd ||= cmd
  used.current.keys ||= keys

  useEffect(() => { setMore(false); scrollTo(0, 0) }, [pathname])
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setCmd((v) => !v) }
      else if (e.altKey && !e.ctrlKey && !e.metaKey) { const n = ALL.find((q) => q.key && e.code === `Digit${q.key}`); if (n) { e.preventDefault(); go(n.to) } }
      else if (e.key === '?' && !typing(e.target)) { e.preventDefault(); setKeys(true) }
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [go])

  const flip = <IconButton icon={theme === 'dark' ? Sun : MoonStar} label={`Use ${theme === 'dark' ? 'light' : 'dark'} theme`} onClick={() => set({ theme: theme === 'dark' ? 'light' : 'dark' })} />
  const tabs = ['/calculator', '/assistant', '/graph', '/finance'].map((t) => ALL.find((n) => n.to === t)!)
  const rest = ALL.filter((n) => !tabs.includes(n))
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[4.5rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)]">
      <a href="#main" className="sr-only z-50 rounded-lg bg-blue px-4 py-2 text-on-blue focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <aside className="sticky top-0 z-30 hidden h-dvh flex-col border-r border-line bg-surface lg:flex">
        <NavLink to="/" className="flex h-16 shrink-0 items-center px-5 max-xl:justify-center max-xl:px-0" aria-label="NEXUS CALC home"><span className="max-xl:hidden"><Logo /></span><span className="xl:hidden"><Logo name={false} /></span></NavLink>
        <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-2 [scrollbar-width:none] max-xl:overflow-visible">
          {NAV.map((g, i) => <ul key={i} className={cx('grid gap-0.5', i > 0 && 'border-t border-line pt-3', i === NAV.length - 1 && 'mt-auto')}>{g.items.map((n) => <li key={n.to}><SideLink n={n} /></li>)}</ul>)}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-line bg-[var(--glass)] px-4 backdrop-blur-lg sm:px-6 lg:h-16">
          <NavLink to="/" className="lg:hidden" aria-label="NEXUS CALC home"><Logo size={28} /></NavLink>
          <button type="button" onClick={() => setCmd(true)} aria-keyshortcuts="Control+K Meta+K" className="flex min-h-10 items-center gap-2.5 rounded-xl border border-line bg-sunken px-3 text-muted transition-colors hover:border-line-strong max-lg:ml-auto max-sm:size-10 max-sm:justify-center max-sm:px-0 sm:w-72 lg:w-96"><Search size={17} aria-hidden /><span className="max-sm:sr-only">Search or calculate</span><span aria-hidden className="ml-auto flex gap-1 max-sm:hidden"><Kbd>{MOD}</Kbd><Kbd>K</Kbd></span></button>
          <div className="flex items-center gap-1 lg:ml-auto">
            {!online && <span role="status" className="mr-1 flex items-center gap-2 rounded-lg bg-amber-soft px-2.5 py-1.5 text-sm text-amber-text"><WifiOff size={15} aria-hidden /><span className="max-sm:sr-only">Offline. The maths still works.</span></span>}
            <IconButton icon={Keyboard} label="Keyboard shortcuts" onClick={() => setKeys(true)} className="max-lg:hidden" />{flip}
          </div>
        </header>
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[86rem] flex-1 px-4 pt-6 pb-28 outline-none sm:px-6 lg:px-8 lg:pt-8 lg:pb-12">
          <ErrorBoundary resetKey={pathname}><Suspense fallback={<Loading />}><Outlet /></Suspense></ErrorBoundary>
        </main>
      </div>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-[var(--glass)] pb-[env(safe-area-inset-bottom)] backdrop-blur-lg lg:hidden">
        {tabs.map((n) => <NavLink key={n.to} to={n.to} className={({ isActive }) => cx('flex min-h-15 flex-col items-center justify-center gap-1 text-xs font-medium', isActive ? 'text-blue-text' : 'text-muted')}><n.icon size={21} aria-hidden />{n.short ?? n.name}</NavLink>)}
        <button type="button" aria-haspopup="dialog" onClick={() => setMore(true)} className={cx('flex min-h-15 flex-col items-center justify-center gap-1 text-xs font-medium', rest.some((n) => n.to !== '/' && pathname.startsWith(n.to)) ? 'text-blue-text' : 'text-muted')}><Ellipsis size={21} aria-hidden />More</button>
      </nav>
      <Dialog open={more} onClose={() => setMore(false)} title="All pages"><ul className="grid grid-cols-2 gap-2">{rest.map((n) => <li key={n.to}><NavLink to={n.to} onClick={() => setMore(false)} className="flex min-h-12 items-center gap-3 rounded-xl border border-line px-3 font-medium"><n.icon size={18} className="shrink-0 text-blue-text" aria-hidden />{n.short ?? n.name}</NavLink></li>)}</ul></Dialog>
      <Suspense fallback={null}>
      {(cmd || used.current.cmd) && <CommandBar open={cmd} onClose={() => setCmd(false)} onShortcuts={() => setKeys(true)} />}
      {(keys || used.current.keys) && <Shortcuts open={keys} onClose={() => setKeys(false)} />}
      {pathname !== '/demo' && !onboarded && <Onboarding />}
      </Suspense>
    </div>
  )
}
function SideLink({ n }: { n: NavItem }) {
  return (
    <NavLink to={n.to} end={n.to === '/'} onPointerEnter={() => void n.load?.()} className={({ isActive }) => cx('group/nav relative flex min-h-10 items-center gap-3 rounded-[0.65rem] px-3 font-medium transition-colors max-xl:justify-center max-xl:px-0', isActive ? 'bg-blue-soft text-text' : 'text-muted hover:bg-raised hover:text-text')}>
      {({ isActive }) => <><n.icon size={18} className={cx('shrink-0', isActive && 'text-blue-text')} aria-hidden /><span className="max-xl:pointer-events-none max-xl:absolute max-xl:left-full max-xl:z-40 max-xl:ml-3 max-xl:rounded-md max-xl:border max-xl:border-line-strong max-xl:bg-raised max-xl:px-2.5 max-xl:py-1 max-xl:text-sm max-xl:whitespace-nowrap max-xl:text-text max-xl:opacity-0 max-xl:group-hover/nav:opacity-100 max-xl:group-focus-visible/nav:opacity-100">{n.name}</span></>}
    </NavLink>
  )
}

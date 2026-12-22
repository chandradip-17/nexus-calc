import { useEffect, useId, useRef } from 'react'
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from 'react'
import { Check, CircleAlert, LoaderCircle, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useToasts } from '../lib/store.ts'

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')

const VARIANTS = {
  primary: 'bg-blue text-on-blue hover:bg-blue-hover font-semibold',
  soft: 'bg-raised text-text border border-line hover:border-line-strong font-medium',
  ghost: 'text-muted hover:text-text hover:bg-raised font-medium',
  violet: 'bg-violet-soft text-violet-text hover:brightness-115 font-medium',
  danger: 'bg-red-soft text-red-text hover:brightness-110 font-medium',
}
type BtnProps = ComponentProps<'button'> & { variant?: keyof typeof VARIANTS; size?: 'sm' | 'md' | 'lg'; icon?: LucideIcon; busy?: boolean }
export const btn = (variant: keyof typeof VARIANTS = 'soft', size: 'sm' | 'md' | 'lg' = 'md', extra = '') =>
  cx('inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[0.65rem] transition-[background-color,border-color,color,filter] duration-150 disabled:opacity-45', size === 'sm' ? 'min-h-9 px-3 text-sm' : size === 'lg' ? 'min-h-12 px-5 text-base' : 'min-h-11 px-4 text-[0.95rem]', VARIANTS[variant], extra)
export function Button({ variant, size, icon: I, busy, className, children, ...p }: BtnProps) {
  return <button type="button" {...p} disabled={p.disabled || busy} aria-busy={busy || undefined} className={btn(variant, size, className)}>{busy ? <LoaderCircle size={16} className="animate-spin" aria-hidden /> : I && <I size={size === 'sm' ? 15 : 17} aria-hidden />}{children}</button>
}
/** Icon-only button. The label names it for screen readers and shows as a tooltip. */
export function IconButton({ icon: I, label, active, className, size = 18, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string; active?: boolean; size?: number }) {
  return (
    <button type="button" aria-label={label} aria-pressed={active} {...p} className={cx('group/tip relative inline-grid size-10 shrink-0 place-items-center rounded-[0.65rem] transition-colors disabled:opacity-40', active ? 'bg-blue-soft text-blue-text' : 'text-muted hover:bg-raised hover:text-text', className)}>
      <I size={size} aria-hidden />
      <span aria-hidden className="pointer-events-none absolute top-full left-1/2 z-40 mt-1.5 hidden -translate-x-1/2 rounded-md border border-line-strong bg-raised px-2 py-1 text-xs whitespace-nowrap text-text shadow-card delay-300 [@media(hover:hover)]:group-hover/tip:block group-focus-visible/tip:block">{label}</span>
    </button>
  )
}

/** One choice from a few. Behaves as a native radio group for keyboard and screen readers. */
export function Segmented<T extends string>({ value, onChange, options, label, className, size = 'md' }: { value: T; onChange: (v: T) => void; options: readonly (readonly [T, string])[]; label: string; className?: string; size?: 'sm' | 'md' }) {
  const name = useId()
  return (
    <div role="radiogroup" aria-label={label} className={cx('inline-flex max-w-full gap-0.5 overflow-x-auto rounded-xl border border-line bg-sunken p-1 [scrollbar-width:none]', className)}>
      {options.map(([v, l]) => (
        <label key={v} className={cx('relative flex flex-1 cursor-pointer items-center justify-center rounded-lg font-medium whitespace-nowrap transition-colors has-focus-visible:outline-2 has-focus-visible:outline-blue-text', size === 'sm' ? 'min-h-8 px-2.5 text-sm' : 'min-h-9 px-3.5 text-[0.93rem]', v === value ? 'bg-raised text-text shadow-card ring-1 ring-line-strong' : 'text-muted hover:text-text')}>
          <input type="radio" name={name} className="absolute inset-0 cursor-pointer opacity-0" checked={v === value} onChange={() => onChange(v)} />{l}
        </label>
      ))}
    </div>
  )
}
export function Switch({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label className={cx('flex items-center justify-between gap-6 py-1', disabled ? 'opacity-50' : 'cursor-pointer')}>
      <span><span className="block font-medium">{label}</span>{hint && <span className="block text-sm text-muted">{hint}</span>}</span>
      <span className="relative shrink-0">
        <input type="checkbox" role="switch" className="peer absolute inset-0 z-10 cursor-pointer opacity-0" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
        <span className="block h-6 w-11 rounded-full bg-line-strong transition-colors peer-checked:bg-blue peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-text" />
        <span className="absolute top-1 left-1 size-4 rounded-full bg-on-blue transition-transform peer-checked:translate-x-5" />
      </span>
    </label>
  )
}
export function Field({ label, hint, error, children, className }: { label: string; hint?: string; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1.5 block text-sm font-medium text-muted">{label}</span>
      {children}
      {error ? <span role="alert" className="mt-1.5 block text-sm text-red-text">{error}</span> : hint && <span className="mt-1.5 block text-sm text-faint">{hint}</span>}
    </label>
  )
}
export const Input = ({ className, ...p }: ComponentProps<'input'>) => <input autoComplete="off" spellCheck={false} {...p} className={cx('field', className)} />
export const Select = ({ className, ...p }: ComponentProps<'select'>) => <select {...p} className={cx('field appearance-auto', className)} />

export function Card({ title, actions, children, className, id, icon: I }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; id?: string; icon?: LucideIcon }) {
  return (
    <section id={id} className={cx('card min-w-0 p-5', className)}>
      {(title || actions) && <div className="mb-4 flex min-h-9 flex-wrap items-center justify-between gap-2">{title && <h2 className="flex items-center gap-2 text-[1.05rem] font-semibold">{I && <I size={18} className="text-blue-text" aria-hidden />}{title}</h2>}{actions && <div className="flex items-center gap-1">{actions}</div>}</div>}
      {children}
    </section>
  )
}
export function PageHeader({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0"><h1 className="text-[1.7rem] font-semibold sm:text-3xl">{title}</h1>{children && <p className="mt-1.5 max-w-[62ch] text-muted">{children}</p>}</div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}
export function Empty({ icon: I, title, children, action }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
      <I size={26} className="text-faint" aria-hidden />
      <p className="font-medium">{title}</p>
      {children && <p className="max-w-[42ch] text-sm text-muted">{children}</p>}
      {action}
    </div>
  )
}
export function ErrorNote({ children }: { children: ReactNode }) {
  return <p role="alert" className="flex items-start gap-2.5 rounded-xl bg-red-soft px-4 py-3 text-red-text"><CircleAlert size={18} className="mt-0.5 shrink-0" aria-hidden /><span>{children}</span></p>
}
export function Loading({ label = 'Loading' }: { label?: string }) {
  return <div role="status" className="flex min-h-40 items-center justify-center gap-3 text-muted"><LoaderCircle size={20} className="animate-spin" aria-hidden />{label}</div>
}

export function Dialog({ open, onClose, title, children, wide, bare }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; bare?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} aria-label={title} onClose={onClose} onCancel={onClose} onClick={(e) => { if (e.target === ref.current) onClose() }} className={cx('m-auto w-[calc(100%-2rem)] rounded-2xl border border-line-strong bg-surface p-0 text-text shadow-card', wide ? 'max-w-2xl' : 'max-w-lg', bare && 'mt-[12vh]')}>
      {open && <div className="rise max-h-[85dvh] overflow-y-auto">{bare ? children : <div className="p-6"><div className="mb-4 flex items-start justify-between gap-4"><h2 className="text-xl font-semibold">{title}</h2><IconButton icon={X} label="Close" onClick={onClose} className="-mt-1.5 -mr-2" /></div>{children}</div>}</div>}
    </dialog>
  )
}
export function Toasts() {
  const { toasts, dismiss } = useToasts()
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 lg:bottom-6">
      {toasts.map((t) => (
        <div key={t.id} className="rise pointer-events-auto flex items-center gap-3 rounded-xl border border-line-strong bg-raised px-4 py-2.5 shadow-card">
          <Check size={16} className="text-cyan-text" aria-hidden />{t.text}
          {t.action && <button type="button" className="min-h-8 rounded px-1 font-semibold text-blue-text hover:underline" onClick={() => { t.action!.run(); dismiss(t.id) }}>{t.action.label}</button>}
        </div>
      ))}
    </div>
  )
}
export const Kbd = ({ children }: { children: ReactNode }) => <kbd className="inline-grid min-w-6 place-items-center rounded-md border border-line-strong bg-sunken px-1.5 py-0.5 font-mono text-xs text-muted">{children}</kbd>

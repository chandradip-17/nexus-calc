import { ChevronDown, CircleAlert, CircleCheck, CircleDashed } from 'lucide-react'
import { useId, useState } from 'react'
import type { Verification } from '../engine/core.ts'
import { pretty } from '../engine/print.ts'
import { cx } from './ui.tsx'

const LOOK = {
  verified: { icon: CircleCheck, tone: 'text-cyan-text', name: 'Checked two ways' },
  partial: { icon: CircleDashed, tone: 'text-amber-text', name: 'Partly checked' },
  unverified: { icon: CircleAlert, tone: 'text-red-text', name: 'Not confirmed' },
}
/** The proof line. Every answer in the app carries one. */
export function Proof({ v, open: initial = false, className }: { v: Verification; open?: boolean; className?: string }) {
  const [open, setOpen] = useState(initial)
  const id = useId()
  const { icon: I, tone, name } = LOOK[v.status]
  return (
    <div className={cx('text-sm', className)}>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="flex min-h-8 max-w-full items-center gap-2 rounded-md text-left text-muted hover:text-text">
        <I size={17} className={cx('shrink-0', tone)} aria-hidden /><span className={cx('font-medium', tone)}>{name}</span><ChevronDown size={15} aria-hidden className={cx('shrink-0 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div id={id} className="rise mt-2 rounded-xl bg-sunken p-3.5">
          <p className="text-muted">{v.summary}</p>
          {v.checks.length > 0 && <dl className="mt-3 grid gap-2">{v.checks.map((c, i) => (
            <div key={i} className="grid gap-x-4 gap-y-0.5 sm:grid-cols-[minmax(9rem,2fr)_3fr]">
              <dt className="text-muted">{pretty(c.label)}</dt>
              <dd className="flex min-w-0 items-start gap-2 font-mono text-[0.83rem] leading-6">{c.ok ? <CircleCheck size={14} className="mt-1.5 shrink-0 text-cyan-text" aria-label="Agrees" /> : <CircleAlert size={14} className="mt-1.5 shrink-0 text-red-text" aria-label="Differs" />}<span className="min-w-0 [overflow-wrap:anywhere]">{pretty(c.value)}</span></dd>
            </div>
          ))}</dl>}
        </div>
      )}
    </div>
  )
}

import type { Step } from '../engine/types.ts'
import { Tex } from './Tex.tsx'

export function Steps({ steps, start = 1 }: { steps: Step[]; start?: number }) {
  return (
    <ol className="grid gap-4" start={start}>
      {steps.map((s, i) => (
        <li key={i} className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3">
          <span aria-hidden className="mt-0.5 grid size-6 place-items-center rounded-full bg-violet-soft font-mono text-xs text-violet-text">{start + i}</span>
          <div className="min-w-0"><p className="font-medium">{s.title}</p>{s.detail && <p className="text-[0.95rem] text-muted">{s.detail}</p>}{s.latex && <Tex block className="mt-1.5">{s.latex}</Tex>}</div>
        </li>
      ))}
    </ol>
  )
}

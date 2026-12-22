import { Link } from 'react-router-dom'
import { formula } from '../engine/formulas.ts'
import { Tex } from './Tex.tsx'

export default function FormulaLinks({ ids }: { ids: string[] }) {
  return (
    <ul className="grid gap-2">{ids.map(formula).filter((f) => f !== undefined).map((f) => (
      <li key={f.id}><Link to={`/learn/${f.id}`} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 rounded-xl border border-line px-4 py-3 transition-colors hover:border-line-strong"><span className="font-medium">{f.name}</span><Tex className="max-w-full overflow-x-auto text-muted">{f.latex}</Tex></Link></li>
    ))}</ul>
  )
}

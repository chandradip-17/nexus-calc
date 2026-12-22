import { Link } from 'react-router-dom'
import { Logo } from '../components/Logo.tsx'
import { Card, PageHeader, btn } from '../components/ui.tsx'
import { useAi, useTitle } from '../lib/hooks.ts'

const CHECKS: [string, string][] = [
  ['Arithmetic', 'Worked out in 64-digit decimals, then again as exact fractions or at higher precision.'],
  ['Equations', 'Every solution is put back into the original equation.'],
  ['Derivatives', 'The formula is compared with the measured slope at several points.'],
  ['Integrals', 'The answer is differentiated, or compared with the area added up numerically.'],
  ['Matrices', 'Results are multiplied back, or compared with a second formula.'],
  ['Money', 'The formula is compared with a month-by-month or year-by-year simulation.'],
  ['Statistics', 'Figures are recomputed with a different formula.'],
]
const LIMITS = ['Some integrals have no formula in ordinary functions. You get a numerical value and a note.', 'Equations outside the known types are solved numerically within a search range, which is stated.', 'The on-device photo reader is made for printed text, not handwriting.', 'Tax bands are an editable starting point, not tax advice.', 'Without a language model, the assistant understands common phrasings rather than any sentence.']
export default function About() {
  useTitle('About')
  const ai = useAi()
  return (
    <div className="max-w-4xl">
      <PageHeader title="About" actions={<Link className={btn('soft')} to="/demo">Watch the demo</Link>}>A calculator should be able to show you why it is right.</PageHeader>
      <div className="grid gap-5">
        <Card><div className="flex flex-wrap items-center justify-between gap-4"><Logo size={40} /><dl className="grid grid-cols-[auto_auto] gap-x-5 gap-y-1 text-sm"><dt className="text-muted">Version</dt><dd className="font-mono">{__VERSION__}</dd><dt className="text-muted">Assistant</dt><dd>{ai ? ai.model : 'Built-in engine'}</dd></dl></div></Card>
        <Card title="How answers are checked"><dl className="grid">{CHECKS.map(([a, b]) => <div key={a} className="grid gap-x-6 border-b border-line py-3 last:border-0 sm:grid-cols-[9rem_1fr]"><dt className="font-medium">{a}</dt><dd className="text-muted">{b}</dd></div>)}</dl><p className="mt-4 text-muted">When the two methods cannot confirm each other, the answer is marked partly checked or not confirmed. The label is never hidden.</p></Card>
        <div className="grid gap-5 md:grid-cols-2">
          <Card title="Known limits"><ul className="grid list-disc gap-2 pl-5 text-muted">{LIMITS.map((l) => <li key={l}>{l}</li>)}</ul></Card>
          <Card title="Privacy"><div className="grid gap-3 text-muted"><p>There are no accounts, trackers or analytics. History, variables and settings stay in this browser.</p><p>{ai ? `Questions to the assistant, and photos you scan, are sent to ${ai.model} through this server. You can turn that off in Settings.` : 'No language model is connected, so questions and photos are handled on this device.'}</p><p>Currency conversion downloads European Central Bank rates. Your amounts are not sent.</p></div></Card>
        </div>
        <Card title="Built with"><p className="text-muted">React, TypeScript, Vite, Tailwind CSS, Framer Motion, KaTeX, Express, Zod and Tesseract. math.js supplies parsing and big-number arithmetic, and Nerdamer helps with symbolic integrals. The solver, verifier, graph renderer and offline assistant were written for NEXUS CALC. No expression is ever run as code.</p></Card>
      </div>
    </div>
  )
}

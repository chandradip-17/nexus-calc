import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { AnimatePresence, motion, MotionConfig } from 'framer-motion'
import { ArrowLeft, ArrowRight, Bot, Pause, Play, ScanLine } from 'lucide-react'
import { Link } from 'react-router-dom'
import { evaluate } from '../engine/core.ts'
import { explain } from '../engine/explain.ts'
import { runTool } from '../engine/finance.ts'
import { answerOnce } from '../lib/chat.ts'
import { useMoney } from '../lib/format.ts'
import { useTitle } from '../lib/hooks.ts'
import { prepare, read, sample } from '../lib/ocr.ts'
import MiniGraph from '../components/MiniGraph.tsx'
import { Proof } from '../components/Proof.tsx'
import { FinanceView, SolutionView } from '../components/Results.tsx'
import { Steps } from '../components/Steps.tsx'
import { Tex } from '../components/Tex.tsx'
import { btn, Button, Card, cx, ErrorNote, IconButton } from '../components/ui.tsx'

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
function Typed({ text, onDone, mono = true }: { text: string; onDone: () => void; mono?: boolean }) {
  const [n, setN] = useState(still() ? text.length : 0)
  const done = useRef(onDone); done.current = onDone
  useEffect(() => { if (n >= text.length) { const t = setTimeout(() => done.current(), 350); return () => clearTimeout(t) } const t = setTimeout(() => setN(n + 1), 38); return () => clearTimeout(t) }, [n, text])
  return <span className={cx(mono && 'font-mono')}><span aria-hidden>{text.slice(0, n)}{n < text.length && <span className="breathe ml-0.5 inline-block h-[1.1em] w-0.5 translate-y-0.5 bg-blue-text" />}</span><span className="sr-only">{text}</span></span>
}
/** Types a prompt, then computes and shows the result. Nothing here is recorded. */
function Scene({ prompt, icon, children, mono }: { prompt: string; icon?: ReactNode; children: ReactNode; mono?: boolean }) {
  const [ready, setReady] = useState(false)
  return <div className="grid gap-6"><p className="flex min-h-13 items-center gap-3 rounded-xl border border-line bg-sunken px-4 py-3 text-lg">{icon}<Typed text={prompt} mono={mono} onDone={() => setReady(true)} /></p>{ready ? <div className="rise">{children}</div> : <div className="min-h-64" />}</div>
}
const SCI = '(sin(60°)^2 + ln(e^3)) × 5! ÷ √(2^4)'
function Calculation() { const r = evaluate(SCI, { angle: 'deg' }); return <div className="grid gap-4"><Tex block className="text-[1.3rem] text-muted">{r.latex}</Tex><p className="font-mono text-5xl font-medium">{r.text}</p>{r.exact && <p className="flex items-center gap-2 text-muted">Exactly <Tex className="text-text">{r.exact.latex}</Tex></p>}<Proof v={r.verification} open /></div> }
function Solve() { const c = answerOnce('Solve x^2 - 5x + 6 = 0').cards[0]; return c.type === 'solution' ? <SolutionView s={c.solution} /> : null }
function Loan() { const { fmt } = useMoney(); const r = runTool('emi', { p: 2500000, r: 8.5, t: 20, x: 0 }); return <><FinanceView r={r} /><p className="mt-4 text-muted">Paying {fmt(5000, true)} more each month would save {fmt(r.rows.find((q) => /interest/i.test(q.label))!.value - runTool('emi', { p: 2500000, r: 8.5, t: 20, x: 5000 }).rows.find((q) => /interest/i.test(q.label))!.value, true)} in interest.</p></> }
function Photo() {
  const [state, set] = useState<{ text?: string; confidence?: number; error?: boolean }>({})
  const [url, setUrl] = useState('')
  useEffect(() => { let off = false; const c = sample(0); setUrl(c.toDataURL('image/jpeg', 0.9)); read(prepare(c, c.width, c.height), () => {}).then((r) => { if (!off) set(r) }).catch(() => { if (!off) set({ error: true }) }); return () => { off = true } }, [])
  const a = state.text ? answerOnce(state.text) : null
  return (
    <div className="grid items-start gap-6 md:grid-cols-2">
      <div>{url && <img src={url} alt="A printed equation: x squared minus 5x plus 6 equals 0" className="w-full rounded-xl" />}<p className="mt-3 text-muted" role="status">{state.error ? '' : state.text ? <>Read as <span className="font-mono text-text">{state.text}</span> with {Math.round(state.confidence!)}% confidence</> : <span className="breathe inline-flex items-center gap-2"><ScanLine size={17} aria-hidden />Reading it on this device</span>}</p></div>
      {state.error ? <ErrorNote>The reader could not start. It needs a connection the first time.</ErrorNote> : a?.cards[0]?.type === 'solution' ? <div className="rise"><SolutionView s={a.cards[0].solution} /></div> : a && <p>{a.text}</p>}
    </div>
  )
}
function Explained() { const e = explain('200 + 15% - 3^2 × 4', { level: 'simple' }); return <div><p className="mb-4 text-muted">{e.intro}</p><Steps steps={e.steps} /><p className="mt-4 text-lg font-medium">{e.outro}</p></div> }

const SCENES: { name: string; say: string; view: ReactNode; to: string; open: string }[] = [
  { name: 'Scientific calculation', say: 'A long expression is worked out as you would write it. The line underneath is the point: a second method has to agree.', view: <Scene prompt={SCI}><Calculation /></Scene>, to: `/calculator?mode=scientific&e=${encodeURIComponent(SCI)}`, open: 'Try it in the calculator' },
  { name: 'Asking in words', say: 'The assistant turns a sentence into maths, solves it exactly and offers more than one method.', view: <Scene mono={false} prompt="Solve x² − 5x + 6 = 0" icon={<Bot size={20} className="shrink-0 text-violet-text" aria-hidden />}><Solve /></Scene>, to: '/assistant', open: 'Ask your own question' },
  { name: 'Seeing the curve', say: 'The same equation as a picture. Roots and turning points are found for you. Drag to move, hover to read.', view: <Scene prompt="y = x^2 - 4x + 3"><MiniGraph fns={['x^2 - 4x + 3']} height={330} link={false} /></Scene>, to: '/graph?f=x%5E2%20-%204x%20%2B%203', open: 'Open Graph Studio' },
  { name: 'A real decision', say: 'A home loan, with the total cost laid out by year. The payment is checked by simulating every month of the loan.', view: <Scene mono={false} prompt="Loan of 25 lakh at 8.5% for 20 years"><Loan /></Scene>, to: '/finance?tool=emi&p=2500000&r=8.5&t=20', open: 'Change the numbers' },
  { name: 'Reading a photo', say: 'A printed equation is read on this device, not uploaded, then solved and checked.', view: <Photo />, to: '/camera', open: 'Try your own picture' },
  { name: 'Explaining it simply', say: 'Any calculation can be taken apart, at the level you ask for.', view: <Scene prompt="200 + 15% − 3² × 4"><Explained /></Scene>, to: '/learn', open: 'Explore the formulas' },
]
const HOLD = 13000
export default function Demo() {
  useTitle('Guided demo')
  const [i, setI] = useState(0)
  const [play, setPlay] = useState(!still())
  const go = useCallback((n: number) => setI(Math.max(0, Math.min(SCENES.length - 1, n))), [])
  useEffect(() => { if (!play) return; const t = setTimeout(() => { if (i < SCENES.length - 1) go(i + 1); else setPlay(false) }, HOLD); return () => clearTimeout(t) }, [i, play])
  useEffect(() => { const on = (e: KeyboardEvent) => { if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName) || (e.target as HTMLElement).getAttribute('role') === 'application' || e.altKey) return; if (e.key === 'ArrowRight') { setPlay(false); go(i + 1) } if (e.key === 'ArrowLeft') { setPlay(false); go(i - 1) } }; addEventListener('keydown', on); return () => removeEventListener('keydown', on) }, [i])
  const s = SCENES[i]
  return (
    <div className="mx-auto max-w-5xl" onPointerDown={(e) => { if ((e.target as HTMLElement).closest('[data-stage]')) setPlay(false) }}>
      <div className="mb-5 flex items-center gap-1.5" role="group" aria-label="Scenes">{SCENES.map((q, k) => <button key={q.name} type="button" aria-label={`Scene ${k + 1}: ${q.name}`} aria-current={k === i} onClick={() => { setPlay(false); go(k) }} className="group flex h-8 flex-1 items-center"><span className="relative h-1 w-full overflow-hidden rounded-full bg-line-strong group-hover:bg-muted"><span className={cx('absolute inset-0 origin-left bg-blue-text', k < i ? '' : k > i ? 'scale-x-0' : play ? 'demo-fill' : '')} style={k === i ? ({ '--hold': `${HOLD}ms` } as React.CSSProperties) : undefined} /></span></button>)}</div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4"><div className="max-w-[60ch]"><h1 className="text-3xl font-semibold">{s.name}</h1><p className="mt-2 text-muted">{s.say}</p></div>
        <div className="flex items-center gap-1"><IconButton icon={ArrowLeft} label="Previous scene" disabled={i === 0} onClick={() => { setPlay(false); go(i - 1) }} /><IconButton icon={play ? Pause : Play} label={play ? 'Pause' : 'Play'} onClick={() => { if (!play && i === SCENES.length - 1) go(0); setPlay(!play) }} /><Button variant="primary" onClick={() => { setPlay(false); go(i + 1) }} disabled={i === SCENES.length - 1}>Next<ArrowRight size={17} aria-hidden /></Button></div></div>
      <div data-stage><MotionConfig reducedMotion="user"><AnimatePresence mode="wait"><motion.div key={i} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.22, ease: [0.2, 0.7, 0.2, 1] }}><Card className="min-h-[24rem] sm:p-7">{s.view}</Card></motion.div></AnimatePresence></MotionConfig></div>
      <p className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-faint">Every scene is computed live in your browser.<Link to={s.to} className={btn('soft', 'sm')}>{s.open}</Link></p>
    </div>
  )
}

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, MotionConfig } from 'framer-motion'
import { MoonStar, Sun } from 'lucide-react'
import { CalcPad } from '../components/CalcPad.tsx'
import { Logo } from '../components/Logo.tsx'
import MiniGraph from '../components/MiniGraph.tsx'
import { Steps } from '../components/Steps.tsx'
import { Tex } from '../components/Tex.tsx'
import { btn, cx, IconButton, Segmented } from '../components/ui.tsx'
import { explain } from '../engine/explain.ts'
import { runTool } from '../engine/finance.ts'
import { FinanceView } from '../components/Results.tsx'
import { useTheme, useTitle } from '../lib/hooks.ts'
import { useSettings } from '../lib/store.ts'

const wrap = 'mx-auto w-full max-w-[75rem] px-5 sm:px-8'
const reveal = { initial: { y: 14 }, whileInView: { y: 0 }, viewport: { once: true, margin: '-80px' }, transition: { duration: 0.4, ease: [0.2, 0.7, 0.2, 1] as const } }
const USES: [string, string, string][] = [
  ['A student', 'Photographs a problem, sees three ways to solve it, then practises the topic it turned out to be weak on.', '/camera'],
  ['A family choosing a loan', 'Moves the years and the rate, and watches the total interest change before signing anything.', '/finance?tool=emi'],
  ['An engineer', 'Plots two curves, reads the crossing point and exports the picture for a report.', '/graph?f=x%5E2&f=x%20%2B%202'],
  ['Anyone double-checking', 'Types a claim such as “is 2 + 3 × 4 = 20?” and learns which step went wrong.', '/assistant?q=Is%202%20%2B%203%20%C3%97%204%20%3D%2020%3F'],
]
const LAYERS: [string, string][] = [
  ['You', 'Type it, tap it, say it or photograph it. Every route ends in the same parser, which only accepts maths.'],
  ['Engine', 'Exact fractions, 64-digit decimals and symbolic algebra, running in your browser. It works offline.'],
  ['Verifier', 'A second, independent method for every answer. It can overrule the first.'],
  ['Language model', 'Optional, and swappable. It explains and plans, but must call the engine for numbers. Any figure the engine did not produce is flagged.'],
]
const NEXT = ['Handwriting recognition that runs on the device', 'Shared worksheets for a class, with each step checked as it is written', 'Units carried through a whole calculation, so metres never meet miles', 'Geometry drawn by hand and measured exactly']

export default function Landing() {
  useTitle('')
  const theme = useTheme()
  const set = useSettings((s) => s.set)
  return (
    <MotionConfig reducedMotion="user"><div className="bg-[image:var(--wash)] bg-no-repeat">
      <header className={cx(wrap, 'flex h-[4.5rem] items-center gap-2')}>
        <Logo /><nav aria-label="Main" className="ml-auto flex items-center gap-1"><Link to="/demo" className={btn('ghost', 'sm', 'max-sm:hidden')}>Demo</Link><Link to="/about" className={btn('ghost', 'sm', 'max-sm:hidden')}>About</Link><IconButton icon={theme === 'dark' ? Sun : MoonStar} label={`Use ${theme === 'dark' ? 'light' : 'dark'} theme`} onClick={() => set({ theme: theme === 'dark' ? 'light' : 'dark' })} /><Link to="/calculator" className={btn('soft', 'sm')}>Open app</Link></nav>
      </header>
      <main>
        <section className={cx(wrap, 'grid items-center gap-x-14 gap-y-10 pt-8 pb-20 lg:min-h-[calc(100dvh-4.5rem)] lg:grid-cols-[minmax(0,1.1fr)_minmax(0,26rem)] lg:pt-2 lg:pb-16')}>
          <div><h1 className="max-w-[12ch] text-[clamp(2.7rem,6.2vw,4.75rem)] leading-[1.02] font-bold tracking-[-0.035em]">Beyond numbers. Beyond limits.</h1><p className="mt-6 max-w-[40ch] text-xl text-muted">The calculator that works out every answer twice, and shows you both.</p><div className="mt-8 flex flex-wrap gap-3"><Link to="/calculator" className={btn('primary', 'lg')}>Start calculating</Link><Link to="/demo" className={btn('soft', 'lg')}>Watch the demo</Link></div></div>
          <div aria-label="Try the calculator"><CalcPad compact initial="0.1 + 0.2" remember={false} /></div>
        </section>

        <section className="border-y border-line bg-surface py-20"><div className={cx(wrap, 'grid gap-12 md:grid-cols-2')}>
          <motion.div {...reveal}><h2 className="text-3xl font-semibold">Calculators ask for trust</h2><p className="mt-4 max-w-[48ch] text-lg text-muted">Most give one number and no reason. Many computers say 0.1 + 0.2 is 0.30000000000000004. Chatbots explain well, but they can state a wrong number with full confidence.</p></motion.div>
          <motion.div {...reveal}><h2 className="text-3xl font-semibold">NEXUS shows its proof</h2><p className="mt-4 max-w-[48ch] text-lg text-muted">Each result is reached by two independent routes. An equation’s solution goes back into the equation. A loan is simulated month by month. If the routes disagree, you are told.</p></motion.div>
        </div></section>

        <Explainer />

        <section className="border-y border-line bg-surface py-20"><div className={wrap}>
          <motion.div {...reveal} className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]"><div><h2 className="text-3xl font-semibold">See where it crosses</h2><p className="mt-4 max-w-[42ch] text-lg text-muted">Graph Studio finds roots, turning points and crossings as you type. Letters become sliders.</p><Link to="/graph" className={btn('soft', 'md', 'mt-6')}>Open Graph Studio</Link></div><MiniGraph fns={['x^2 - 4x + 3', 'x - 1']} height={340} link={false} /></motion.div>
        </div></section>

        <section className={cx(wrap, 'py-20')}><motion.div {...reveal} className="grid items-start gap-10 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]"><div className="card p-6 max-lg:order-2"><Money /></div><div className="lg:pt-8"><h2 className="text-3xl font-semibold">Know what a loan really costs</h2><p className="mt-4 max-w-[42ch] text-lg text-muted">Interest, EMI, mortgage, SIP, tax and five more, each with a chart, a yearly table and the working.</p><Link to="/finance" className={btn('soft', 'md', 'mt-6')}>Open Financial Tools</Link></div></motion.div></section>

        <section className="border-y border-line bg-surface py-20"><div className={wrap}><h2 className="text-3xl font-semibold">Who it helps</h2><ul className="mt-8 grid gap-x-12 md:grid-cols-2">{USES.map(([who, what, to]) => <li key={who} className="border-t border-line py-6"><Link to={to} className="group block rounded-lg"><h3 className="text-xl font-semibold group-hover:text-blue-text">{who}</h3><p className="mt-2 max-w-[48ch] text-muted">{what}</p></Link></li>)}</ul></div></section>

        <section className={cx(wrap, 'grid gap-14 py-20 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]')}>
          <div><h2 className="text-3xl font-semibold">How it fits together</h2><ol className="mt-8">{LAYERS.map(([n, d], i) => <li key={n} className="grid gap-x-8 gap-y-1 border-l-2 py-4 pl-6 sm:grid-cols-[9rem_1fr]" style={{ borderColor: ['var(--line-strong)', 'var(--blue)', 'var(--cyan)', 'var(--violet)'][i] }}><h3 className="text-lg font-semibold">{n}</h3><p className="text-muted">{d}</p></li>)}</ol></div>
          <div><h2 className="text-3xl font-semibold">What comes next</h2><ul className="mt-8 grid gap-4 text-muted">{NEXT.map((n) => <li key={n} className="border-b border-line pb-4">{n}</li>)}</ul></div>
        </section>

        <section className="border-t border-line bg-surface py-24"><div className={cx(wrap, 'flex flex-wrap items-center justify-between gap-8')}><h2 className="max-w-[18ch] text-4xl font-semibold sm:text-5xl">An answer you can check.</h2><Link to="/calculator" className={btn('primary', 'lg')}>Start calculating</Link></div></section>
      </main>
      <footer className={cx(wrap, 'flex flex-wrap items-center justify-between gap-4 py-8 text-sm text-muted')}><Logo size={24} /><nav aria-label="Footer" className="flex gap-1">{[['Demo', '/demo'], ['Learn', '/learn'], ['About', '/about'], ['Settings', '/settings']].map(([n, to]) => <Link key={to} to={to} className={btn('ghost', 'sm')}>{n}</Link>)}</nav></footer>
    </div></MotionConfig>
  )
}
function Explainer() {
  const [level, setLevel] = useState<'standard' | 'simple'>('simple')
  const e = explain('2 + 3 × 4²', { level })
  return (
    <section className={cx(wrap, 'py-20')}><motion.div {...reveal} className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
      <div className="lg:pt-6"><h2 className="text-3xl font-semibold">Ask it why</h2><p className="mt-4 max-w-[42ch] text-lg text-muted">Every calculation can be taken apart, step by step, at the level you want.</p><Segmented className="mt-6" label="Explanation level" value={level} onChange={setLevel} options={[['simple', 'Like I’m 12'], ['standard', 'Standard']]} /></div>
      <div className="card p-6 sm:p-8"><Tex block className="mb-6 text-[1.4rem]">{'2 + 3 \\times 4^{2}'}</Tex><Steps steps={e.steps} /></div>
    </motion.div></section>
  )
}
function Money() {
  const [t, setT] = useState('20')
  return <><Segmented size="sm" className="mb-5" label="Loan length" value={t} onChange={setT} options={[['10', '10 years'], ['20', '20 years'], ['30', '30 years']]} /><FinanceView r={runTool('emi', { p: 2500000, r: 8.5, t: Number(t), x: 0 })} /></>
}

import { useEffect, useRef, useState } from 'react'
import { Check, Flame, Lightbulb, Play, RotateCcw, SkipForward, X } from 'lucide-react'
import { CalcError } from '../engine/core.ts'
import { checkAnswer, makeQuestion, POINTS, SECONDS } from '../engine/challenges.ts'
import type { Difficulty, Question } from '../engine/challenges.ts'
import { Steps } from '../components/Steps.tsx'
import { Tex } from '../components/Tex.tsx'
import { Button, Card, cx, Input, PageHeader, Segmented } from '../components/ui.tsx'
import { useTitle } from '../lib/hooks.ts'
import { toast, useProgress } from '../lib/store.ts'

const TOTAL = 8
const ABOUT: Record<Difficulty, string> = { easy: 'Mental arithmetic, percentages and simple equations.', medium: 'Order of operations, equations and powers.', hard: 'Quadratics, systems, trigonometry and calculus.' }
type Result = { q: Question; given: string; right: boolean; points: number }
interface Game { level: Difficulty; q: Question; n: number; score: number; streak: number; left: number; result: Result | null; hint: boolean; log: Result[] }

export default function Challenges() {
  useTitle('Challenges')
  const [level, setLevel] = useState<Difficulty>('easy')
  const [game, setGame] = useState<Game | null>(null)
  const [done, setDone] = useState<Game | null>(null)
  const start = () => { setDone(null); setGame({ level, q: makeQuestion(level), n: 1, score: 0, streak: 0, left: SECONDS[level], result: null, hint: false, log: [] }) }
  const { rounds, add } = useProgress()
  const finish = (g: Game) => {
    const topics: Record<string, [number, number]> = {}
    for (const r of g.log) { const t = (topics[r.q.topic] ??= [0, 0]); t[1]++; if (r.right) t[0]++ }
    add({ at: Date.now(), difficulty: g.level, score: g.score, correct: g.log.filter((r) => r.right).length, total: g.log.length, topics })
    setGame(null); setDone(g)
  }
  if (game) return <Play8 game={game} set={setGame} finish={finish} quit={() => setGame(null)} />
  const best = Math.max(0, ...rounds.filter((r) => r.difficulty === level).map((r) => r.score))
  return (
    <>
      <PageHeader title="Challenges">Eight questions against the clock. Every one comes with a worked answer, right or wrong.</PageHeader>
      {done && <Summary g={done} again={start} />}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card title={done ? 'Play again' : 'New round'}>
          <div className="grid gap-5"><Segmented label="Difficulty" value={level} onChange={setLevel} options={[['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']]} />
            <p className="text-muted">{ABOUT[level]} You get {SECONDS[level]} seconds a question and up to {POINTS[level]} points, plus a bonus for answering quickly.</p>
            {best > 0 && <p>Your best here is <strong className="font-semibold">{best}</strong>.</p>}
            <Button variant="primary" size="lg" icon={Play} onClick={start}>Start</Button></div>
        </Card>
        <Progress />
      </div>
    </>
  )
}
function Play8({ game: g, set, finish, quit }: { game: Game; set: (f: (g: Game | null) => Game | null) => void; finish: (g: Game) => void; quit: () => void }) {
  const [text, setText] = useState('')
  const [problem, setProblem] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const settle = (right: boolean, given: string) => set((s) => {
    if (!s || s.result) return s
    const streak = right ? s.streak + 1 : 0
    const points = right ? Math.round((POINTS[s.level] * (s.hint ? 0.5 : 1)) + (POINTS[s.level] / 2) * (s.left / SECONDS[s.level]) + Math.min(streak - 1, 5)) : 0
    const result = { q: s.q, given, right, points }
    return { ...s, result, streak, score: s.score + points, log: [...s.log, result] }
  })
  useEffect(() => { if (g.result) return; const t = setInterval(() => set((s) => (s && !s.result ? { ...s, left: Math.max(0, s.left - 1) } : s)), 1000); return () => clearInterval(t) }, [g.n, !!g.result])
  useEffect(() => { if (g.left === 0 && !g.result) settle(false, '') }, [g.left])
  useEffect(() => { if (g.result) next.current?.focus(); else { setText(''); setProblem(''); input.current?.focus() } }, [g.n, !!g.result])
  const submit = () => { if (!text.trim()) return; try { settle(checkAnswer(g.q, text), text) } catch (e) { setProblem(e instanceof CalcError ? e.message : 'That could not be read as a number.') } }
  const go = () => { if (g.log.length >= TOTAL) finish(g); else set((s) => s && { ...s, q: makeQuestion(s.level, Math.random, s.q.topic), n: s.n + 1, left: SECONDS[s.level], result: null, hint: false }) }
  const r = g.result
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="sr-only">Challenge round</h1>
      <div className="mb-4 flex items-center justify-between gap-4"><p className="font-medium">Question {g.n} of {TOTAL}</p><div className="flex items-center gap-4 tabular-nums">{g.streak > 1 && <span className="flex items-center gap-1.5 text-amber-text"><Flame size={17} aria-hidden />{g.streak} in a row</span>}<span className="font-semibold">{g.score} points</span><Button size="sm" variant="ghost" onClick={quit}>Quit</Button></div></div>
      <div className="mb-5 h-1.5 overflow-hidden rounded-full bg-line" role="timer" aria-label={`${g.left} seconds left`}><div className={cx('h-full origin-left transition-transform duration-1000 ease-linear', g.left <= 5 ? 'bg-red-text' : 'bg-blue')} style={{ transform: `scaleX(${g.left / SECONDS[g.level]})` }} /></div>
      <Card className="sm:p-8">
        <p className="text-sm text-muted">{g.q.topic}</p>
        <p className="mt-1 text-xl font-semibold">{g.q.prompt}</p>
        {g.q.latex && <Tex block className="mt-4 text-[1.5rem]">{g.q.latex}</Tex>}
        {!r ? (
          <form className="mt-7" onSubmit={(e) => { e.preventDefault(); submit() }}>
            <div className="flex gap-2"><Input ref={input} aria-label="Your answer" value={text} onChange={(e) => { setText(e.target.value); setProblem('') }} placeholder="Your answer" className="min-h-12 font-mono text-lg" /><Button type="submit" size="lg" variant="primary" disabled={!text.trim()}>Check</Button></div>
            {problem && <p role="alert" className="mt-2 text-sm text-amber-text">{problem} This does not count as a wrong answer.</p>}
            <div className="mt-3 flex gap-1"><Button size="sm" variant="ghost" icon={Lightbulb} disabled={g.hint} onClick={() => set((s) => s && { ...s, hint: true })}>Hint, for half the points</Button><Button size="sm" variant="ghost" icon={SkipForward} onClick={() => settle(false, '')}>Skip</Button></div>
            {g.hint && <p className="mt-3 rounded-xl bg-violet-soft px-4 py-3 text-violet-text">{g.q.hint}</p>}
          </form>
        ) : (
          <div className="rise mt-6 grid gap-5" role="status">
            <p className={cx('flex items-center gap-2.5 rounded-xl px-4 py-3 font-medium', r.right ? 'bg-cyan-soft text-cyan-text' : 'bg-red-soft text-red-text')}>{r.right ? <Check size={19} aria-hidden /> : <X size={19} aria-hidden />}{r.right ? `Correct. ${r.points} points.` : g.left === 0 ? `Out of time. The answer is ${r.q.answerText}.` : r.given ? `Not this time. The answer is ${r.q.answerText}.` : `Skipped. The answer is ${r.q.answerText}.`}</p>
            <Steps steps={r.q.steps} />
            <Button ref={next} variant="primary" size="lg" onClick={go}>{g.log.length >= TOTAL ? 'See your result' : 'Next question'}</Button>
          </div>
        )}
      </Card>
    </div>
  )
}
function Summary({ g, again }: { g: Game; again: () => void }) {
  const right = g.log.filter((r) => r.right).length
  const missed = g.log.filter((r) => !r.right)
  return (
    <Card className="rise mb-5">
      <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-muted">{right === g.log.length ? 'A perfect round' : right >= g.log.length / 2 ? 'Good round' : 'Round finished'}</p><p className="text-4xl font-semibold tabular-nums">{g.score} points</p><p className="mt-1 text-muted">{right} of {g.log.length} correct</p></div><Button icon={RotateCcw} onClick={again}>Another round</Button></div>
      {missed.length > 0 && <div className="mt-5 border-t border-line pt-4"><h2 className="mb-2 font-semibold">Worth another look</h2><ul className="grid gap-1">{missed.map((r, i) => <li key={i}><details><summary className="flex min-h-11 items-center gap-3 rounded-lg"><span className="text-muted">{r.q.topic}</span>{r.q.latex ? <Tex className="overflow-x-auto overflow-y-hidden">{r.q.latex}</Tex> : <span className="truncate">{r.q.prompt}</span>}<span className="ml-auto font-mono">{r.q.answerText}</span></summary><div className="py-3 pl-2"><Steps steps={r.q.steps} /></div></details></li>)}</ul></div>}
    </Card>
  )
}
function Progress() {
  const { rounds, clear } = useProgress()
  const topics = new Map<string, [number, number]>()
  for (const r of rounds) for (const [t, [a, b]] of Object.entries(r.topics)) { const v = topics.get(t) ?? [0, 0]; topics.set(t, [v[0] + a, v[1] + b]) }
  const list = [...topics].sort((a, b) => a[1][0] / a[1][1] - b[1][0] / b[1][1])
  return (
    <Card title="Your progress" actions={rounds.length > 0 && <Button size="sm" variant="ghost" onClick={() => { const old = rounds; clear(); toast('Progress cleared', { label: 'Undo', run: () => useProgress.setState({ rounds: old }) }) }}>Clear</Button>}>
      {!rounds.length ? <p className="text-muted">Finish a round and your accuracy by topic will show here, weakest first.</p> : <>
        <p className="mb-4 text-muted">{rounds.length} round{rounds.length > 1 ? 's' : ''}, {rounds.reduce((s, r) => s + r.correct, 0)} of {rounds.reduce((s, r) => s + r.total, 0)} questions correct.</p>
        <ul className="grid gap-3.5">{list.map(([t, [a, b]]) => <li key={t}><div className="mb-1.5 flex justify-between gap-4"><span>{t}</span><span className="text-muted tabular-nums">{a} of {b}</span></div><div className="h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-blue" style={{ width: `${(a / b) * 100}%` }} /></div></li>)}</ul></>}
    </Card>
  )
}

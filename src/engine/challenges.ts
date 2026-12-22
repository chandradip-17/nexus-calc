/** Endless generated questions. The engine checks every answer, including the ones shown as correct. */
import { CalcError, bigValue, evaluate, parse } from './core.ts'
import { explain } from './explain.ts'
import { solveEquation, solveSystem } from './solve.ts'
import { differentiate, integrate } from './calculus.ts'
import type { Step } from './types.ts'

export type Difficulty = 'easy' | 'medium' | 'hard'
export interface Question { topic: string; prompt: string; latex?: string; answer: number; answerText: string; steps: Step[]; hint: string }
export const SECONDS: Record<Difficulty, number> = { easy: 30, medium: 60, hard: 120 }
export const POINTS: Record<Difficulty, number> = { easy: 10, medium: 25, hard: 50 }

type Rng = () => number
const int = (r: Rng, a: number, b: number) => a + Math.floor(r() * (b - a + 1))
const pick = <T>(r: Rng, a: readonly T[]): T => a[Math.floor(r() * a.length)]
const calc = (topic: string, expr: string, hint: string, prompt = 'Work this out.'): Question => {
  const e = evaluate(expr, { angle: 'deg' })
  return { topic, prompt, latex: e.latex, answer: e.number!, answerText: e.exact && e.exact.text.length < 12 ? e.exact.text : e.text, steps: explain(expr, { angle: 'deg' }).steps, hint }
}
const nz = (r: Rng, a: number, b: number) => { let v = 0; while (v === 0) v = int(r, a, b); return v }
const sg = (n: number) => (n < 0 ? `- ${-n}` : `+ ${n}`)

const MAKERS: Record<Difficulty, ((r: Rng) => Question)[]> = {
  easy: [
    (r) => calc('Order of operations', `${int(r, 2, 20)} + ${int(r, 2, 12)} * ${int(r, 2, 12)}`, 'Multiply before you add.'),
    (r) => calc('Percentages', `${pick(r, [5, 10, 15, 20, 25, 40, 50, 75])}% * ${int(r, 2, 30) * 20}`, 'Find 10% first, then scale it.', 'What is this percentage of the number?'),
    (r) => { const n = int(r, 4, 20); return calc('Square roots', `sqrt(${n * n})`, 'Which number times itself gives this?') },
    (r) => calc('Negative numbers', `${-int(r, 2, 15)} - ${int(r, 2, 20)} + ${int(r, 2, 30)}`, 'Move along a number line.'),
    (r) => calc('Powers', `${int(r, 2, 6)}^${int(r, 2, 4)}`, 'Multiply the base by itself.'),
    (r) => { const b = int(r, 3, 12); return calc('Division', `${b * int(r, 6, 20)} / ${b}`, 'Think of the matching multiplication.') },
  ],
  medium: [
    (r) => { const a = nz(r, 2, 9); const x = nz(r, -9, 12); const b = nz(r, -20, 20); const s = solveEquation(`${a}x ${sg(b)} = ${a * x + b}`); return { topic: 'Linear equations', prompt: 'Find x.', latex: s.problemLatex, answer: x, answerText: String(x), steps: s.methods[0].steps, hint: 'Undo the addition or subtraction first.' } },
    (r) => { const p = int(r, 1, 9); const q = int(r, p + 1, 12); const s = solveEquation(`x^2 ${sg(-(p + q))}x ${sg(p * q)} = 0`); return { topic: 'Quadratics', prompt: 'Find the larger solution.', latex: s.problemLatex, answer: q, answerText: String(q), steps: s.methods[0].steps, hint: 'Find two numbers that multiply to the last term and add to the middle one.' } },
    (r) => { const b = pick(r, [2, 3, 5, 10]); const e = int(r, 2, b === 2 ? 8 : 4); return calc('Logarithms', `log(${b ** e}, ${b})`, `How many ${b}s multiply to give this?`) },
    (r) => calc('Fractions', `${int(r, 1, 5)}/${int(r, 2, 6)} + ${int(r, 1, 5)}/${int(r, 2, 6)}`, 'Use a common denominator. Fractions are accepted.'),
    (r) => { const t = pick(r, [['sin', 30], ['cos', 60], ['tan', 45], ['sin', 90], ['cos', 180], ['sin', 150], ['cos', 120]] as const); return { ...calc('Trigonometry', `${t[0]}(${t[1]})`, 'Picture the unit circle.'), prompt: 'Work this out. The angle is in degrees.' } },
    (r) => { const o = int(r, 2, 20) * 20; const c = pick(r, [10, 20, 25, 50]); const n = o * (1 + c / 100); const s = solveEquation(`x*(1 + ${c}/100) = ${n}`); return { topic: 'Reverse percentages', prompt: `A price rose by ${c}% to ${n}. What was it before?`, answer: o, answerText: String(o), steps: s.methods[0].steps, hint: `The new price is ${100 + c}% of the old one.` } },
  ],
  hard: [
    (r) => { const [a, b, x] = [int(r, 1, 5), nz(r, -8, 8), int(r, 1, 4)]; const d = differentiate(`${a}x^3 ${sg(b)}x`); const y = evaluate(d.answerText, { vars: { x: String(x) } }); return { topic: 'Derivatives', prompt: `Find the slope at x = ${x}.`, latex: `f(x) = ${a === 1 ? '' : a}x^{3} ${sg(b)}x`, answer: y.number!, answerText: y.text, steps: [...d.methods[0].steps, { title: `Put in x = ${x}`, latex: `f'(${x}) = ${y.text}` }], hint: 'Differentiate first, then substitute.' } },
    (r) => { const [a, b] = [int(r, 1, 3) * 3, int(r, 1, 4)]; const s = integrate(`${a}x^2`, { from: '0', to: String(b) }); return { topic: 'Integrals', prompt: 'Find the area.', latex: s.problemLatex, answer: Number(s.answerText), answerText: s.answerText, steps: s.methods[0].steps, hint: 'Raise the power by one and divide by it.' } },
    (r) => { const [x, y] = [nz(r, -6, 9), nz(r, -6, 9)]; const [a, b, c] = [int(r, 2, 5), int(r, 1, 4), int(r, 1, 4)]; const s = solveSystem([`${a}x + ${b}y = ${a * x + b * y}`, `x - ${c}y = ${x - c * y}`]); return { topic: 'Simultaneous equations', prompt: 'Find x.', latex: s.problemLatex, answer: x, answerText: String(x), steps: s.methods[0].steps, hint: 'Eliminate y.' } },
    (r) => { const n = int(r, 6, 10); return { ...calc('Combinations', `nCr(${n}, ${int(r, 2, 4)})`, 'Order does not matter.'), prompt: 'How many ways are there to choose?' } },
    (r) => { const b = int(r, 2, 5); const e = int(r, 3, 6); const s = solveEquation(`${b}^x = ${b ** e}`); return { topic: 'Exponential equations', prompt: 'Find x.', latex: s.problemLatex, answer: e, answerText: String(e), steps: s.methods[0].steps, hint: 'Write the right side as a power.' } },
    (r) => { const n = int(r, 20, 60); return { ...calc('Series', `${n}*(${n}+1)/2`, 'Pair the first number with the last.'), prompt: `What do the whole numbers from 1 to ${n} add up to?`, latex: undefined } },
  ],
}

export function makeQuestion(d: Difficulty, rng: Rng = Math.random, avoid?: string): Question {
  let q = pick(rng, MAKERS[d])(rng)
  for (let i = 0; i < 5 && q.topic === avoid; i++) q = pick(rng, MAKERS[d])(rng)
  return q
}
/** Accepts any equivalent form: 1/2, 0.5, 50%, sqrt(0.25). */
export function checkAnswer(q: Question, given: string): boolean {
  const v = bigValue(parse(given.replace(/^\s*[a-z]\s*=\s*/i, '')), {}, 'deg')
  if (!v) throw new CalcError('Enter a number or fraction.')
  return Math.abs(Number(v) - q.answer) <= 0.0051 * (Number.isInteger(q.answer) ? 1e-6 : 1) * Math.max(1, Math.abs(q.answer))
}

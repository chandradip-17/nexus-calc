import { describe, expect, it } from 'vitest'
import { CalcError } from '../src/engine/core.ts'
import { runTool } from '../src/engine/finance.ts'
import { describe as summarise, probability, regression, parseData } from '../src/engine/statistics.ts'
import { evaluateProgram, toBase, flipBit } from '../src/engine/programmer.ts'
import { CATEGORIES, convert, findUnit } from '../src/engine/units.ts'
import { analyse, parsePlot } from '../src/engine/graph.ts'
import { FORMULAS, discover, solveFormula } from '../src/engine/formulas.ts'
import { checkAnswer, makeQuestion } from '../src/engine/challenges.ts'

describe('finance', () => {
  const row = (r: ReturnType<typeof runTool>, label: RegExp) => r.rows.find((x) => label.test(x.label))!.value
  it('compound interest', () => { const r = runTool('compound', { p: 50000, r: 8, t: 5, n: 1 }); expect(r.headline.value).toBeCloseTo(73466.4, 1); expect(r.verification.status).toBe('verified') })
  it('simple interest', () => expect(runTool('simple', { p: 10000, r: 5, t: 3 }).headline.value).toBeCloseTo(1500, 6))
  it('EMI', () => { const r = runTool('emi', { p: 1e6, r: 9, t: 10, x: 0 }); expect(r.headline.value).toBeCloseTo(12667.58, 2); expect(row(r, /total paid/i)).toBeCloseTo(1520109.29, 1) })
  it('EMI at zero interest is just the loan split up', () => expect(runTool('emi', { p: 12000, r: 0, t: 1, x: 0 }).headline.value).toBeCloseTo(1000, 8))
  it('SIP', () => expect(runTool('sip', { p: 10000, r: 12, t: 15, g: 0 }).headline.value).toBeCloseTo(5045760, -1))
  it('income tax on 15 lakh', () => expect(runTool('tax', { i: 1500000 }).verification.status).toBe('verified'))
  it('profit and loss', () => expect(runTool('profit', { c: 100, s: 80, q: 1, f: 0 }).headline).toMatchObject({ label: 'Loss', value: 20 }))
  it('rejects bad amounts', () => { expect(() => runTool('emi', { p: -5, r: 9, t: 10 })).toThrow(); expect(() => runTool('compound', { p: NaN, r: 8, t: 5 })).toThrow() })
})

describe('statistics', () => {
  it('describes data', () => { const s = summarise([2, 4, 4, 4, 5, 5, 7, 9]); expect([s.mean, s.median, s.sdPop, s.modes[0], s.range]).toEqual([5, 4.5, 2, 4, 7]); expect(s.sdSample).toBeCloseTo(2.13809, 5) })
  it('handles a single value', () => expect(summarise([5]).sdSample).toBeNull())
  it('reads messy lists', () => expect(parseData('1, 2;3\n4  5')).toEqual([1, 2, 3, 4, 5]))
  it('fits lines and curves', () => { const l = regression([[1, 3], [2, 5], [3, 7]], 'linear'); expect(l.coef[0]).toBeCloseTo(1, 9); expect(l.coef[1]).toBeCloseTo(2, 9); expect(l.r2).toBeCloseTo(1, 9); expect(regression([[0, 0], [1, 1], [2, 4], [3, 9]], 'quadratic').coef[2]).toBeCloseTo(1, 8) })
  it('computes probabilities', () => { expect(probability('normal', { a: 0, b: 1 }, -1.96, 1.96).p).toBeCloseTo(0.95, 3); expect(probability('binomial', { a: 10, b: 0.5 }, 5, 5).p).toBeCloseTo(0.24609375, 8); expect(probability('poisson', { a: 3, b: 0 }, 0, 0).p).toBeCloseTo(Math.exp(-3), 9) })
})

describe('programmer', () => {
  const run = (s: string, base: 2 | 8 | 10 | 16 = 10, width: 8 | 16 | 32 | 64 = 32, signed = true) => evaluateProgram(s, { base, width, signed }).value
  it.each([['12 AND 10', 8n], ['12 OR 10', 14n], ['12 XOR 10', 6n], ['NOT 0', -1n], ['1 << 4', 16n], ['256 >> 2', 64n], ['7 / 2', 3n]])('%s', (s, v) => expect(run(s)).toBe(v))
  it('converts bases', () => { expect(toBase(255n, 16, 32)).toBe('FF'); expect(toBase(-1n, 2, 8)).toBe('11111111'); expect(run('FF', 16)).toBe(255n); expect(run('1010', 2)).toBe(10n) })
  it('wraps at the word size', () => { const r = evaluateProgram('127 + 1', { base: 10, width: 8, signed: true }); expect(r.value).toBe(-128n); expect(r.overflow).toBe(true) })
  it('flips bits', () => expect(flipBit(0n, 3, { width: 8, signed: false })).toBe(8n))
  it('rejects digits outside the base', () => { expect(() => run('12', 2)).toThrow(); expect(() => run('5 / 0')).toThrow() })
})

describe('units', () => {
  const c = (v: number, a: string, b: string) => convert(v, findUnit(a)!.unit, findUnit(b)!.unit)
  it.each([[100, 'celsius', 'fahrenheit', 212], [-40, 'celsius', 'fahrenheit', -40], [1, 'mile', 'km', 1.609344], [1, 'kg', 'lb', 2.2046226218], [36, 'km/h', 'm/s', 10]])('%d %s in %s', (v, a, b, r) => expect(c(v, a, b)).toBeCloseTo(r, 8))
  it('round trips every unit', () => { for (const k of CATEGORIES) for (const u of k.units) { const back = convert(convert(300, u, k.units[0]), k.units[0], u); expect(Math.abs(back - 300) / 300).toBeLessThan(1e-9) } })
  it('refuses below absolute zero', () => expect(() => c(-300, 'celsius', 'kelvin')).toThrow())
})

describe('graph', () => {
  it('finds roots, turning points and the y-intercept', () => {
    const f = analyse([parsePlot('y = x^2 - 4x + 3')], -10, 10)
    expect(f.filter((q) => q.kind === 'root').map((q) => q.x).sort()).toEqual([expect.closeTo(1, 8), expect.closeTo(3, 8)])
    const min = f.find((q) => q.kind === 'min')!
    expect([min.x, min.y]).toEqual([expect.closeTo(2, 6), expect.closeTo(-1, 8)])
    expect(f.find((q) => q.kind === 'intercept')!.y).toBeCloseTo(3, 9)
  })
  it('finds intersections', () => expect(analyse([parsePlot('x^2'), parsePlot('x+2')], -5, 5).filter((q) => q.kind === 'intersection').map((q) => Math.round(q.x * 1e6) / 1e6).sort()).toEqual([-1, 2]))
  it('exposes adjustable letters', () => { const p = parsePlot('a*x^2+b', { a: 2, b: 1 }); expect(p.params.sort()).toEqual(['a', 'b']); expect(p.f(3)).toBe(19) })
  it('does not call an asymptote a root', () => expect(analyse([parsePlot('1/x')], -5, 5).filter((q) => q.kind === 'root')).toHaveLength(0))
})

describe('formulas', () => {
  const solvable = FORMULAS.filter((f) => f.equation && f.vars)
  it.each(solvable.map((f) => [f.id, f] as const))('%s can be solved for each of its letters', (_, f) => {
    for (const v of f.vars!) {
      const given = Object.fromEntries(f.vars!.filter((q) => q.s !== v.s).map((q) => [q.s, String(q.sample)]))
      const got = Number(solveFormula(f, v.s, given).value)
      expect(Math.abs(got - v.sample) / Math.max(1, Math.abs(v.sample)), `${f.id}.${v.s} = ${got}`).toBeLessThan(0.02)
    }
  })
  it('suggests formulas', () => { expect(discover('sqrt(3^2+4^2)')[0].id).toBe('pythagoras'); expect(discover('2+2')).toHaveLength(0) })
})

describe('challenges', () => {
  it('writes questions whose own answer is accepted', () => { for (const d of ['easy', 'medium', 'hard'] as const) for (let i = 0; i < 25; i++) { const q = makeQuestion(d); expect(checkAnswer(q, q.answerText), q.prompt + q.answerText).toBe(true); expect(checkAnswer(q, String(q.answer + 1))).toBe(false); expect(q.steps.length).toBeGreaterThan(0) } })
  it('asks again when an answer cannot be read', () => { const q = makeQuestion('easy'); expect(() => checkAnswer(q, 'abc(')).toThrow(CalcError); expect(() => checkAnswer(q, '')).toThrow(CalcError) })
})

describe('formula hints', () => {
  it('suggests combinations only for the full pattern', () => {
    expect(discover('5!/3').map((f) => f.id)).not.toContain('combinations')
    expect(discover('10!/(3!*7!)').map((f) => f.id)).toContain('combinations')
  })
})

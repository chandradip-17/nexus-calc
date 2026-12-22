import { describe, expect, it } from 'vitest'
import { assignment, CalcError, evaluate, group } from '../src/engine/core.ts'
import { explain } from '../src/engine/explain.ts'

const deg = (s: string) => evaluate(s, { angle: 'deg' })
const text = (s: string) => deg(s).text

describe('arithmetic', () => {
  it.each([
    ['2+3*4', '14'], ['(2+3)*4', '20'], ['-3^2', '-9'], ['(-3)^2', '9'], ['2^3^2', '512'], ['10/4', '2.5'], ['7 mod 3', '1'],
    ['0.1+0.2', '0.3'], ['1.1*3', '3.3'], ['0.3-0.1', '0.2'], ['5-8', '-3'], ['-4*-5', '20'], ['1/3*3', '1'], ['6/2(1+2)', '9'],
    ['200+10%', '220'], ['200-10%-5', '175'], ['15%*240', '36'], ['50%', '0.5'], ['5!', '120'], ['0!', '1'], ['1,234+1', '1235'], ['1,00,000+1', '100001'],
    ['12×3÷4', '9'], ['√16', '4'], ['3²+4²', '25'],
  ])('%s = %s', (a, b) => expect(text(a)).toBe(b))
  it('keeps exact fractions', () => { expect(deg('1/3+1/6').exact?.text).toBe('1/2'); expect(deg('0.1+0.2').exact?.text).toBe('3/10') })
  it('handles very large and very small numbers', () => {
    expect(text('2^100')).toMatch(/^1\.2676506002/)
    expect(deg('2^100').exact?.text).toBe('1267650600228229401496703205376')
    expect(deg('10^-20').number).toBe(1e-20)
    expect(deg('170!').number! / 7.257415615307994e306).toBeCloseTo(1, 10)
  })
  it('marks results verified', () => expect(deg('0.1+0.2').verification.status).toBe('verified'))
})

describe('scientific', () => {
  it.each([
    ['sin(30)', 0.5], ['cos(60)', 0.5], ['tan(45)', 1], ['asin(1)', 90], ['atan(1)', 45], ['sin(180)', 0], ['cos(90)', 0], ['ln(e)', 1], ['log(1000)', 3], ['log(8,2)', 3], ['log2(1024)', 10],
    ['sinh(0)', 0], ['cosh(0)', 1], ['e^0', 1], ['nCr(5,2)', 10], ['nPr(5,2)', 20], ['10 nCr 3', 120], ['cbrt(27)', 3], ['abs(-7)', 7], ['1.5e3', 1500], ['gcd(12,18)', 6], ['lcm(4,6)', 12],
  ])('%s = %f', (a, b) => expect(deg(a).number).toBeCloseTo(b, 12))
  it('uses radians when asked', () => expect(evaluate('sin(pi/2)', { angle: 'rad' }).number).toBe(1))
  it('recognises exact values', () => { expect(deg('sin(60)').exact?.text).toMatch(/3/); expect(deg('sqrt(8)').exact?.text).toMatch(/2/) })
  it('works with complex numbers', () => { const r = deg('sqrt(-4)'); expect(r.kind).toBe('complex'); expect(r.text).toBe('2i'); expect(text('(1+2i)*(3-i)')).toBe('5 + 5i') })
  it('uses saved variables', () => expect(evaluate('2*rate+1', { vars: { rate: '5' } }).text).toBe('11'))
})

describe('invalid input', () => {
  it.each(['1/0', '5 mod 0', 'tan(90)', 'ln(0)', '(2+3', '2+*3', '', 'foo(3)', '2+', 'log(-1,0)', '(-3)!'])('rejects %s with a readable message', (s) => {
    let err: unknown
    try { deg(s) } catch (e) { err = e }
    expect(err).toBeInstanceOf(CalcError)
    expect((err as Error).message.length).toBeGreaterThan(8)
  })
  it.each(['import("fs")', 'process.exit()', 'constructor', 'x=3;x', 'a.b', 'evaluate("1")', '[1,2].map(x)', 'f(x)=x', '"a"+"b"', '__proto__', 'createUnit("a")'])('never runs %s', (s) => expect(() => deg(s)).toThrow(CalcError))
  it('refuses runaway input', () => { expect(() => deg('9^9^9^9')).toThrow(CalcError); expect(() => deg('1+'.repeat(900) + '1')).toThrow(CalcError); expect(() => deg('100000000!')).toThrow(CalcError) })
})

describe('helpers', () => {
  it('groups digits by locale', () => { expect(group('1234567.891', 'en-US')).toBe('1,234,567.891'); expect(group('1234567', 'en-IN')).toBe('12,34,567') })
  it('reads assignments', () => { expect(assignment('rate = 8%')?.name).toBe('rate'); expect(assignment('2+2')).toBeNull(); expect(() => assignment('pi = 3')).toThrow() })
  it('explains in order of operations', () => { const e = explain('2+3*4'); expect(e.steps).toHaveLength(2); expect(e.steps[0].latex).toContain('12'); expect(e.steps[1].latex).toContain('14') })
  it('has a simpler level', () => expect(explain('2+3*4', { level: 'simple' }).steps[0].detail).not.toBe(explain('2+3*4').steps[0].detail))
})

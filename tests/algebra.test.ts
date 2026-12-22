import { describe, expect, it } from 'vitest'
import { solveEquation, solveSystem, factorPolynomial, expandPolynomial } from '../src/engine/solve.ts'
import { differentiate, integrate, limit, sequence, sumSeries, taylor } from '../src/engine/calculus.ts'
import { matrixOperation, readMatrix } from '../src/engine/linalg.ts'

const flat = (s: string) => s.replace(/\s/g, '')

describe('equations', () => {
  it.each([
    ['2x+5=15', ['x=5']], ['x^2-5x+6=0', ['x=2', 'x=3']], ['x^2=2', ['x=√2', '-√2']], ['x^3-6x^2+11x-6=0', ['x=1', 'x=2', 'x=3']], ['1/x=4', ['x=1/4']], ['2^x=8', ['x=3']], ['x^2+1=0', ['i']],
  ])('%s', (q, parts) => { const s = solveEquation(q); parts.forEach((p) => expect(flat(s.answerText)).toContain(p)); expect(s.verification.status).toBe('verified') })
  it('offers three methods for a quadratic', () => expect(solveEquation('x^2-5x+6=0').methods.length).toBe(3))
  it('spots no solution and every solution', () => { expect(solveEquation('x+1=x').answerText).toMatch(/no solution/i); expect(solveEquation('2(x+1)=2x+2').answerText).toMatch(/every|all/i) })
  it('discards false roots', () => expect(flat(solveEquation('sqrt(x+2)=x').answerText)).toBe('x=2'))
  it('rearranges formulas', () => expect(flat(solveEquation('v=u+a*t', 't').answerText)).toMatch(/v-u|u-v/))
  it('solves systems', () => { expect(flat(solveSystem('x+y=5; x-y=1').answerText)).toBe('x=3,y=2'); expect(flat(solveSystem(['x+y+z=6', '2y+5z=-4', '2x+5y-z=27']).answerText)).toBe('x=5,y=3,z=-2') })
  it('spots inconsistent systems', () => expect(solveSystem('x+y=1; x+y=2').answerText).toMatch(/no solution/i))
  it('factors and expands', () => { expect(flat(factorPolynomial('x^2-5x+6').answerText)).toMatch(/\(x-[23]\)\*?\(x-[23]\)/); expect(flat(expandPolynomial('(x+1)^3').answerText)).toBe('x^3+3x^2+3x+1') })
})

describe('calculus', () => {
  it.each([['x^2+3x', '2x+3'], ['sin(x)', 'cos(x)'], ['x^4', '4x^3'], ['5', '0']])("d/dx %s", (f, d) => { const s = differentiate(f); expect(flat(s.answerText)).toBe(d); expect(s.verification.status).toBe('verified') })
  it('finds higher derivatives', () => expect(flat(differentiate('x^4', { order: 2 }).answerText)).toBe('12x^2'))
  it('integrates', () => { expect(integrate('x^2', { from: '0', to: '3' }).answerText).toBe('9'); expect(flat(integrate('sin(x)').answerText)).toBe('-cos(x)+C') })
  it('reports divergence instead of inventing a value', () => expect(integrate('1/x^2', { from: '-1', to: '1' }).answerText).toMatch(/converge/i))
  it('finds limits', () => { expect(limit('sin(x)/x', '0').answerText).toBe('1'); expect(limit('(1+1/x)^x', 'inf').answerText).toBe('e'); expect(limit('1/x', '0').answerText).toMatch(/not exist/i) })
  it('sums series', () => { expect(sumSeries('k', '1', '100').answerText).toBe('5050'); expect(sumSeries('1/2^k', '0', 'inf').answerText).toBe('2'); expect(sumSeries('1/k', '1', 'inf').answerText).toMatch(/diverge|not converge/i) })
  it('expands Taylor series', () => expect(flat(taylor('e^x', '0', 3).answerText)).toMatch(/1\+x\+/))
  it('continues sequences', () => { expect(sequence('2,4,8,16').answerText).toMatch(/32/); expect(sequence('1,1,2,3,5,8').answerText).toMatch(/13/); expect(sequence('1,4,9,16').answerText).toMatch(/25/) })
})

describe('matrices', () => {
  const A = readMatrix([['1', '2'], ['3', '4']])
  it('finds determinants and inverses exactly', () => { expect(matrixOperation('det', A).answerText).toBe('-2'); expect(flat(matrixOperation('inv', A).answerText)).toBe('[[-2,1],[3/2,-1/2]]') })
  it('refuses to invert a singular matrix', () => { const r = (() => { try { return matrixOperation('inv', readMatrix([['1', '2'], ['2', '4']])).answerText } catch (e) { return (e as Error).message } })(); expect(r).toMatch(/no inverse|zero/i) })
  it('multiplies and checks shapes', () => { expect(flat(matrixOperation('mul', A, A).answerText)).toBe('[[7,10],[15,22]]'); expect(() => matrixOperation('mul', A, readMatrix([['1', '2', '3']]))).toThrow() })
  it('finds rank and eigenvalues', () => { expect(matrixOperation('rank', readMatrix([['1', '2'], ['2', '4']])).answerText).toContain('1'); expect(matrixOperation('eigen', readMatrix([['2', '0'], ['0', '3']])).answerText).toMatch(/3.*2|2.*3/) })
})

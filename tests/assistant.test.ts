import { describe, expect, it } from 'vitest'
import { ask } from '../src/assistant/local.ts'
import { callTool } from '../src/assistant/tools.ts'
import { unconfirmed } from '../src/assistant/ground.ts'
import { wordsToNumbers } from '../src/assistant/language.ts'
import type { Context, Reply } from '../src/assistant/types.ts'

const o = { angle: 'deg' as const, vars: {}, money: (n: number) => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 }) }
const talk = (...m: string[]): Reply => { let ctx: Context = {}; let r!: Reply; for (const q of m) { const a = ask(q, ctx, o); ctx = a.ctx; r = a.reply } return r }

describe('offline assistant', () => {
  it.each([
    [['Calculate the compound interest on ₹50,000 at 8% for 5 years.'], /73,466\.4/],
    [['Solve 2x + 5 = 15.'], /x = 5/],
    [['Find the derivative of x² + 3x.'], /2x \+ 3/],
    [['Explain the Pythagorean theorem.'], /right-angled/],
    [['Calculate my monthly EMI.'], /need.*loan amount/i],
    [['Calculate my monthly EMI.', '10 lakh', '9%', '10 years'], /12,667\.58/],
    [['Calculate the compound interest on ₹50,000 at 8% for 5 years.', 'what about 10 years?'], /1,07,946\.25/],
    [['what is 7*8+1', 'explain this calculation like I\'m 12'], /step/],
    [['x^2-5x+6=0', 'show me another method'], /quadratic formula/],
    [['five plus six times two'], /17/], [['20 is what percent of 80'], /25%/], [['100 celsius to fahrenheit'], /212/],
    [['is 2+3*4 = 20?'], /addition was done first/], [['is 7*8 = 56?'], /right/], [['next number in 2, 4, 8, 16'], /32/],
  ])('%s', (m, want) => expect(talk(...m).text).toMatch(want))
  it.each(['what is the weather', 'tell me a joke', 'what is 5 bananas plus 3', 'who won in 1998', ''])('does not invent an answer to "%s"', (q) => { const r = talk(q); expect(r.cards).toHaveLength(0); expect(r.text).toMatch(/could not/) })
  it('passes on engine errors', () => expect(talk('1/0').text).toMatch(/zero/))
  it('reads number words', () => { expect(wordsToNumbers('two hundred and five')).toBe('205'); expect(wordsToNumbers('2.5 lakh')).toBe('250000'); expect(wordsToNumbers('10k')).toBe('10000'); expect(wordsToNumbers('one crore')).toBe('10000000') })
})

describe('tools for language models', () => {
  it('computes through the engine', () => expect(JSON.parse(callTool('calculate', { expression: '2^10' }).content).result).toBe('1024'))
  it('returns a usable error for bad input', () => { for (const [n, i] of [['calculate', {}], ['calculate', { expression: '2+' }], ['solve', { equations: 3 }], ['nope', {}], ['finance', { tool: 'emi', values: { zz: 1 } }]] as const) { const r = callTool(n, i); expect(r.ok).toBe(false); expect(r.content.length).toBeGreaterThan(5) } })
})

describe('grounding check', () => {
  const evidence = [callTool('finance', { tool: 'emi', values: { p: 1e6, r: 9, t: 10 } }).content]
  it('accepts figures the engine produced, however they are rounded', () => expect(unconfirmed('You pay ₹12,667.58 a month, about 12,668. In total ₹15,20,109, or 15.2 lakh, at 9% over 10 years.', evidence)).toEqual([]))
  it('flags a figure nobody computed', () => expect(unconfirmed('Your EMI is ₹12,900.', evidence)).toEqual(['12,900']))
  it('ignores step numbers', () => expect(unconfirmed('1. Divide by 2\n13. Done', [])).toEqual([]))
})

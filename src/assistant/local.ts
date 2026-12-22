/**
 * NEXUS AI without a network: a rule-based reader of maths questions.
 * It either hands the question to the engine or says plainly that it did not understand.
 */
import { CalcError, evaluate, parse, freeSymbols, bigValue } from '../engine/core.ts'
import type { Angle } from '../engine/core.ts'
import { explain } from '../engine/explain.ts'
import type { Level } from '../engine/explain.ts'
import { differentiate, integrate, limit, sequence, sumSeries, taylor } from '../engine/calculus.ts'
import { expandPolynomial, factorPolynomial, solveEquation, solveSystem } from '../engine/solve.ts'
import { discover, formula } from '../engine/formulas.ts'
import { runTool, tool } from '../engine/finance.ts'
import { describe } from '../engine/statistics.ts'
import { convert, findUnit, showNumber } from '../engine/units.ts'
import { matrixOperation, readMatrix } from '../engine/linalg.ts'
import { pretty } from '../engine/print.ts'
import type { Solution } from '../engine/types.ts'
import { amounts, strip, toMath, wordsToNumbers } from './language.ts'
import type { Card, Context, Reply } from './types.ts'

export interface AskOptions { angle: Angle; vars: Record<string, string>; money: (n: number) => string }
type Out = { reply: Reply; ctx: Context }

const reply = (text: string, cards: Card[] = [], followUps: string[] = []): Reply => ({ text, cards, followUps, source: 'engine' })

export function ask(message: string, ctx: Context, o: AskOptions): Out {
  const raw = message.trim()
  try {
    for (const rule of [pendingSlots, followUp, concept, check, calculus, algebra, plot, matrix, statistics, conversion, finance, percentages, sequences, equation, arithmetic]) {
      const r = rule(raw, ctx, o)
      if (r) return r
    }
  } catch (e) {
    if (e instanceof CalcError) return { reply: reply(e.message, [], []), ctx }
    throw e
  }
  const near = discover(raw, 3)
  if (near.length && !/\d/.test(raw) && raw.split(/\s+/).length <= 6) return lesson(near, ctx)
  if (near.length) return { reply: reply('I could not turn that into a calculation, but these formulas look related.', [{ type: 'formula', ids: near.map((f) => f.id) }], [`Explain ${near[0].name.toLowerCase()}`]), ctx }
  return {
    reply: reply('I could not turn that into maths. Without a language model connected, I handle calculations, equations, calculus, money questions, statistics, unit conversions and formula explanations. Try one of these.', [], ['Solve 2x + 5 = 15', 'Derivative of x² + 3x', 'EMI on 10 lakh at 9% for 10 years', 'Explain the Pythagorean theorem']),
    ctx,
  }
}

/* ------------------------------------------------------------------ answers */

function fromSolution(s: Solution, ctx: Context, lead?: string): Out {
  const more = s.methods.length > 1 ? ['Show me another method'] : []
  return { reply: reply(lead ?? `${pretty(s.answerText)}${s.approx ? `\n${pretty(s.approx)}` : ''}`, [{ type: 'solution', solution: s }], [...more, 'Explain it like I’m 12', ...(s.plot ? ['Plot it'] : [])]), ctx: { ...ctx, pending: undefined, methodIndex: 0, last: { kind: 'solution', solution: s } } }
}
function fromExpression(expr: string, ctx: Context, o: AskOptions, level: Level = 'standard', lead?: string): Out {
  const result = evaluate(expr, { angle: o.angle, vars: o.vars })
  const explanation = explain(expr, { angle: o.angle, vars: o.vars, level })
  const exact = result.exact && result.exact.text.length < 30 ? ` (exactly ${result.exact.text})` : ''
  return { reply: reply(lead ?? `${pretty(result.expression)} = ${result.text}${exact}`, [{ type: 'evaluation', result, explanation }], level === 'simple' ? [] : ['Explain it like I’m 12']), ctx: { ...ctx, pending: undefined, last: { kind: 'evaluation', expr } } }
}
function fromFinance(toolId: string, values: Record<string, number>, ctx: Context, o: AskOptions): Out {
  const t = tool(toolId)
  const result = runTool(toolId, values)
  const h = result.headline
  const text = `${h.label}: ${h.kind === 'money' ? o.money(h.value) : `${Number(h.value.toFixed(2))}%`}. ${result.rows.slice(0, 2).map((r) => `${r.label}: ${r.kind === 'money' ? o.money(r.value) : r.kind === 'percent' ? `${Number(r.value.toFixed(2))}%` : Number(r.value.toFixed(2))}`).join('. ')}.`
  const ups = toolId === 'emi' ? ['What if the rate is 8%?', 'What about 15 years?'] : toolId === 'compound' ? ['What if it is compounded monthly?', 'What about 10 years?'] : toolId === 'sip' ? ['What about 20 years?', 'What if I invest 15,000?'] : []
  return { reply: reply(text, [{ type: 'finance', toolId, name: t.name, values, result }], [...ups, 'Explain it like I’m 12']), ctx: { ...ctx, pending: undefined, last: { kind: 'finance', toolId, values } } }
}

/* -------------------------------------------------------------------- rules */

type Rule = (raw: string, ctx: Context, o: AskOptions) => Out | null

const pendingSlots: Rule = (raw, ctx, o) => {
  const p = ctx.pending
  if (!p) return null
  if (/^(cancel|never ?mind|stop)\b/i.test(raw)) return { reply: reply('Okay, dropped that.'), ctx: { ...ctx, pending: undefined } }
  const a = amounts(raw)
  const any = a.percents.length + a.money.length > 0 || a.years !== null
  if (!any) return null
  const values = fill(p.toolId, { ...p.values }, raw, p.missing)
  return complete(p.toolId, values, ctx, o)
}

const SIMPLE = /\b(like i'?m|like i’m|as if i(?:'|’)?m|for a|to a)\s*(a\s*)?(\d+|five|ten|twelve|kid|child|beginner)|\bsimpl(?:e|er|y)\b|\beli5\b|\bin plain english\b/i
const followUp: Rule = (raw, ctx, o) => {
  const last = ctx.last
  const t = raw.toLowerCase()
  const short = t.split(/\s+/).length <= 12
  if (!last || !short) return null
  const refersBack = /\b(this|that|it|the answer|the result|again|steps?|calculation)\b/.test(t) || /^(why|how|how come|explain)\W*$/.test(t)
  if (/\b(another|different|other|second|alternative)\s+(method|way|approach)\b/.test(t) && last.kind === 'solution') {
    const n = last.solution.methods.length
    if (n < 2) return { reply: reply('I only have one method for this type of problem.'), ctx }
    const k = ((ctx.methodIndex ?? 0) + 1) % n
    const s = { ...last.solution, methods: [...last.solution.methods.slice(k), ...last.solution.methods.slice(0, k)] }
    return { reply: reply(`Here it is by ${s.methods[0].name.toLowerCase()}. The answer is the same: ${pretty(s.answerText)}.`, [{ type: 'solution', solution: s }], n > 2 ? ['Show me another method'] : []), ctx: { ...ctx, methodIndex: k } }
  }
  if (/^(plot|graph|draw|show)( it| that| this)?( on a graph)?\W*$/.test(t) && last.kind === 'solution' && last.solution.plot) return { reply: reply('Here is the graph.', [{ type: 'plot', fns: last.solution.plot }]), ctx }
  if ((SIMPLE.test(raw) && (refersBack || /^explain/.test(t))) || (refersBack && /\b(explain|why|how|steps?|understand|show)\b/.test(t)) || /^(why|how|how come|explain)\W*$/.test(t)) {
    const simple = SIMPLE.test(raw)
    if (last.kind === 'evaluation') return fromExpression(last.expr, ctx, o, simple ? 'simple' : 'standard', explain(last.expr, { angle: o.angle, vars: o.vars, level: simple ? 'simple' : 'standard' }).intro)
    if (last.kind === 'formula') { const f = formula(last.id)!; return { reply: reply(`${f.plain}\n\n${f.why}`, [{ type: 'formula', ids: [f.id] }]), ctx } }
    if (last.kind === 'solution') return { reply: reply(simple ? plainStory(last.solution) : `Here are the steps. ${last.solution.verification.summary}`, [{ type: 'solution', solution: last.solution }]), ctx }
    const t0 = tool(last.toolId)
    return { reply: reply(simple ? moneyStory(last.toolId) : `${t0.blurb} Each step is below.`, [{ type: 'finance', toolId: last.toolId, name: t0.name, values: last.values, result: runTool(last.toolId, last.values) }]), ctx }
  }
  if (last.kind === 'finance' && /^(what (about|if)|how about|and|now|try|make it|change|for|at|with)\b/.test(t)) {
    const a = amounts(raw)
    const n = freq(raw)
    if (a.percents.length || a.years !== null || a.money.length || n) {
      const v = { ...last.values }
      const f = tool(last.toolId).fields
      if (a.percents.length) v[f.find((q) => q.kind === 'percent')!.id] = a.percents[0]
      if (a.years !== null) v[f.find((q) => q.kind === 'years')!.id] = a.years
      if (a.money.length) v[f.find((q) => q.kind === 'money')!.id] = a.money[0]
      if (n && 'n' in v) v.n = n
      return fromFinance(last.toolId, v, ctx, o)
    }
  }
  if (last.kind === 'evaluation' && /^(?:(?:and |then |now )?(?:times|plus|minus|divided by|multiplied by|squared|cubed)|[+*/^×÷])/i.test(raw)) return fromExpression(`(${last.expr}) ${toMath(raw.replace(/^(and|then|now)\s+/i, ''))}`, ctx, o)
  return null
}
const freq = (t: string) => (/half[- ]?yearly|semi[- ]?annual/i.test(t) ? 2 : /quarter/i.test(t) ? 4 : /\bcompounded monthly|\bmonthly compound|\bmonthly\b/i.test(t) ? 12 : /\bdaily\b/i.test(t) ? 365 : 0)

function plainStory(s: Solution): string {
  const t = s.title.toLowerCase()
  if (t.startsWith('solve')) return `Think of the equation as a balanced scale. Whatever you do to one side, you must do to the other, so it stays level. Keep undoing things until the letter is alone. Here that gives ${pretty(s.answerText)}. To check, put the answer back in and see that both sides weigh the same.`
  if (t.includes('derivative')) return `A derivative tells you how steep a curve is at each spot, like the slope under your feet on a hill. The answer, ${pretty(s.answerText)}, is a recipe: put in a position and it tells you the steepness there.`
  if (t.includes('integral')) return `An integral adds up lots of very thin slices to find a total, like finding the area of a pond by laying narrow planks across it. The answer is ${pretty(s.answerText)}.`
  if (t.includes('limit')) return `A limit asks where something is heading, even if it never quite arrives. Here the values head to: ${pretty(s.answerText)}.`
  if (t.includes('factor')) return `Factoring is multiplication in reverse. Just as 12 is 3 × 4, this expression is ${pretty(s.answerText)}.`
  return `The idea is to break it into small moves. The answer is ${pretty(s.answerText)}, and each move is listed below.`
}
const moneyStory = (id: string): string => ({
  compound: 'Picture a snowball. Each year your money earns a bit extra, and next year that extra earns too. So it grows faster the longer it rolls.',
  simple: 'Someone pays you the same small rent every year for borrowing your money. The rent never changes.',
  emi: 'You borrow a big amount and pay it back in equal monthly pieces. Early on, most of each piece is rent for the money. Later, most of it pays back the money itself.',
  mortgage: 'You pay part of the house now and borrow the rest. Each month you pay a fixed piece of the loan, plus a share of tax and insurance.',
  sip: 'You drop the same amount into a jar every month, and the jar itself grows a little. The first coins have the longest time to grow, so they end up doing the most work.',
} as Record<string, string>)[id] ?? 'It comes down to a few small steps, listed below.'

const concept: Rule = (raw, ctx) => {
  const t = strip(raw)
  if (/\d/.test(raw.replace(/\b(?:like|as if)\b.*$/i, ''))) return null
  const asks = /^(explain|define|describe|teach me|what('?s| is| are| does)|tell me about|state|how does|how do|why does|formula for|give me the formula|show me the formula|derive|prove)\b/i.test(raw.trim()) || /\bformula\b|\btheorem\b|\brule\b.*\?/i.test(raw)
  if (!asks || /\b(derivative|integral|limit) of\b.*\bx/i.test(raw)) return null
  const hit = discover(t, 3)
  return hit.length ? lesson(hit, ctx) : null
}
function lesson(hit: ReturnType<typeof discover>, ctx: Context): Out {
  const f = hit[0]
  const example = f.vars && f.solveFor ? `\n\n**Example.** With ${f.vars.filter((v) => v.s !== f.solveFor).map((v) => `${v.name.toLowerCase()} = ${v.sample}`).join(', ')}, ${f.vars.find((v) => v.s === f.solveFor)!.name.toLowerCase()} = ${f.vars.find((v) => v.s === f.solveFor)!.sample}.` : ''
  return { reply: reply(`**${f.name}.** ${f.plain}\n\n**Why it works.** ${f.why}\n\n**Where it helps.** ${f.use}${example}`, [{ type: 'formula', ids: hit.map((h) => h.id) }], hit.slice(1).map((h) => `Explain ${h.name}`)), ctx: { ...ctx, pending: undefined, last: { kind: 'formula', id: f.id } } }
}

const check: Rule = (raw, ctx, o) => {
  const m = raw.match(/^(?:is|check(?: if| that| whether)?|verify(?: that)?|did i get(?: this)?(?: right)?:?|am i right(?: that)?:?|is it (?:true|correct) that|i (?:got|think|calculated)(?: that)?)\s*:?\s*(.+?)(?:\s+(?:correct|right|true))?[?.!\s]*$/i)
  if (!m || !/=|\bequals?\b|\bis\b/i.test(m[1])) return null
  const sol = m[1].match(/^([a-z])\s*(?:=|is)\s*(-?[\w./()√^]+)\s+(?:is\s+)?(?:a\s+|the\s+)?(?:solution|root|answer)\s+(?:to|of|for)\s+(.+)$/i)
  if (sol) {
    const s = solveEquation(toMath(sol[3]), sol[1])
    const v = bigValue(parse(sol[2]))
    const roots = s.answerText.split(', ').map((q) => q.split(' = ')[1]).filter(Boolean).map((q) => { try { return bigValue(parse(q)) } catch { return null } })
    const ok = v && roots.some((r) => r && r.minus(v).abs().lt('1e-9'))
    return fromSolution(s, ctx, ok ? `Yes. ${sol[1]} = ${sol[2]} works.` : `No. ${sol[1]} = ${sol[2]} does not satisfy the equation. The correct answer is ${pretty(s.answerText)}.`)
  }
  const eq = toMath(m[1]).replace(/\bis\b/i, '=')
  const [l, r] = eq.split('=')
  if (r === undefined || !r.trim() || freeSymbols(parse(l, { free: 'any', vars: o.vars })).length || freeSymbols(parse(r, { free: 'any', vars: o.vars })).length) return null
  const [a, b] = [evaluate(l, { angle: o.angle, vars: o.vars }), evaluate(r, { angle: o.angle, vars: o.vars })]
  const [x, y] = [a.number ?? NaN, b.number ?? NaN]
  const tol = /\./.test(r) ? 0.5 * 10 ** -((r.trim().split('.')[1] ?? '').replace(/\D.*/, '').length) : 1e-12 * Math.max(1, Math.abs(x))
  const ok = Math.abs(x - y) <= tol
  const why = ok ? '' : slip(l, y, x)
  const out = fromExpression(l, ctx, o, 'standard', ok ? `Yes, that is right. ${pretty(a.expression)} = ${a.text}.` : `Not quite. ${pretty(a.expression)} is ${a.text}, not ${b.text}.${why}`)
  return out
}
/** Names the likely mistake when a wrong answer matches a well-known slip. */
function slip(expr: string, given: number, right: number): string {
  const near = (v: number) => Math.abs(v - given) < 1e-9 * Math.max(1, Math.abs(given))
  const m = expr.match(/^\s*(-?[\d.]+)\s*([+-])\s*([\d.]+)\s*([*/×÷])\s*([\d.]+)\s*$/)
  if (m) { const s = Number(m[1]) + (m[2] === '+' ? 1 : -1) * Number(m[3]); if (near(/[*×]/.test(m[4]) ? s * Number(m[5]) : s / Number(m[5]))) return ` It looks like the ${m[2] === '+' ? 'addition' : 'subtraction'} was done first. Multiplication and division come before it.` }
  const p = expr.match(/^\s*(-?[\d.]+)\s*\^\s*([\d.]+)\s*$/)
  if (p && near(Number(p[1]) * Number(p[2]))) return ` It looks like ${p[1]} was multiplied by ${p[2]}. A power means multiplying ${p[1]} by itself.`
  const sq = expr.match(/^\s*\(\s*([\d.]+)\s*\+\s*([\d.]+)\s*\)\s*\^\s*2\s*$/)
  if (sq && near(Number(sq[1]) ** 2 + Number(sq[2]) ** 2)) return ' The middle term 2ab is missing: (a + b)² = a² + 2ab + b².'
  if (near(-right)) return ' Only the sign is wrong.'
  if (near(right * 10) || near(right / 10)) return ' The digits are right, but the decimal point is one place out.'
  return ''
}

const tidyExpr = (s: string) => toMath(strip(s)).replace(/^(?:of|the function|function|the expression|f\(x\)\s*=|y\s*=)\s*/i, '').replace(/\s+(?:with respect to|wrt)\s+[a-z]$/i, '').replace(/\s*d[a-z]$/, '').trim()

const calculus: Rule = (raw, ctx) => {
  let m = raw.match(/\b(first|second|third|fourth|1st|2nd|3rd|4th)?\s*(?:derivative|slope|gradient)\s+(?:of\s+)?(.+)$/i) ?? raw.match(/^()(?:.*?\b)?(?:differentiate|d\/dx)\s+(?:of\s+)?(.+)$/i)
  if (m && /[a-z]/i.test(m[2])) {
    const order = { second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4 }[(m[1] ?? '').toLowerCase() as 'second'] ?? 1
    const at = m[2].match(/^(.*?)\s+(?:at|when|where)\s+([a-z])\s*=\s*(.+?)[?.!]*$/i)
    const s = differentiate(tidyExpr(at ? at[1] : m[2]), { order })
    if (at) { const e = evaluate(s.answerText, { vars: { [at[2]]: at[3] } }); return fromSolution({ ...s, methods: [{ ...s.methods[0], steps: [...s.methods[0].steps, { title: `Put in ${at[2]} = ${at[3]}`, latex: `${e.latex} = ${e.resultLatex}` }] }] }, ctx, `The slope at ${at[2]} = ${at[3]} is ${e.text}. The derivative is ${pretty(s.answerText)}.`) }
    return fromSolution(s, ctx)
  }
  m = raw.match(/\b(?:integrate|integral(?:\s+of)?|antiderivative(?:\s+of)?|area under)\s+(?:of\s+|the curve\s+)?(.+)$/i) ?? raw.match(/^∫\s*(.+)$/)
  if (m) {
    const b = m[1].match(/^(.*?)\s*(?:dx|dt)?\s+(?:from|between)\s+(.+?)\s+(?:to|and)\s+(.+?)[?.!]*$/i)
    const body = (b ? b[1] : m[1]).replace(/\s*d[xt]\s*$/i, '')
    return fromSolution(integrate(tidyExpr(body), b ? { from: toMath(b[2].replace(/^[a-z]\s*=\s*/i, '')), to: toMath(b[3]) } : {}), ctx)
  }
  m = raw.match(/\blim(?:it)?\s+(?:of\s+)?(.+?)\s+(?:as\s+|when\s+)?([a-z])\s*(?:approaches|goes to|tends to|->|→|to)\s*(.+?)(?:\s+from\s+(?:the\s+)?(left|right|above|below))?[?.!]*$/i)
  if (m) return fromSolution(limit(tidyExpr(m[1].replace(/\s+as$/i, '')), toMath(m[3]), { variable: m[2], side: m[4] ? (/left|below/i.test(m[4]) ? 'left' : 'right') : 'both' }), ctx)
  m = raw.match(/\b(?:sum|series|summation)\s+(?:of\s+)?(.+?)\s+(?:from|for)\s+([a-z])\s*=\s*(-?\d+)\s+to\s+(.+?)[?.!]*$/i)
  if (m) return fromSolution(sumSeries(tidyExpr(m[1]), m[3], m[4], m[2]), ctx)
  m = raw.match(/\b(?:taylor|maclaurin)\s+(?:series|polynomial|expansion)\s+(?:of|for)\s+(.+?)(?:\s+(?:about|around|at)\s+(?:[a-z]\s*=\s*)?(\S+?))?(?:\s+(?:to|of|up to)\s+(?:order|degree)\s+(\d+))?[?.!]*$/i)
  if (m) return fromSolution(taylor(tidyExpr(m[1]), m[2] ?? '0', m[3] ? Number(m[3]) : 5), ctx)
  return null
}

const algebra: Rule = (raw, ctx) => {
  let m = raw.match(/\bfactor(?:i[sz]e)?\s+(.+?)[?.!]*$/i)
  if (m && /[a-z]\s*(\^|²|³)|[a-z]\s*[+-]/i.test(m[1])) return fromSolution(factorPolynomial(tidyExpr(m[1])), ctx)
  m = raw.match(/\b(?:expand|simplify|multiply out)\s+(.+?)[?.!]*$/i)
  if (m && /[a-z]/i.test(m[1]) && freeSymbols(parse(tidyExpr(m[1]), { free: 'any' })).length === 1 && !/=/.test(m[1])) return fromSolution(expandPolynomial(tidyExpr(m[1])), ctx)
  m = raw.match(/\b(?:roots?|zeros?|zeroes|solutions?)\s+(?:of|to|for)\s+(.+?)[?.!]*$/i)
  if (m && !/square|cube/i.test(raw) && /[a-z]/i.test(m[1])) return fromSolution(solveSystem(toMath(m[1])), ctx)
  return null
}

const plot: Rule = (raw, ctx) => {
  const m = raw.match(/^(?:please\s+)?(?:plot|graph|draw|sketch|show (?:me )?(?:the|a) graph of)\s+(?:the\s+)?(?:graph\s+of\s+|function\s+|curve\s+)?(.+?)[?.!]*$/i)
  if (!m) return null
  const fns = m[1].split(/\s+and\s+|\s*,\s*(?![^(]*\))|\s*;\s*/i).map((s) => tidyExpr(s))
  for (const f of fns) if (!freeSymbols(parse(f, { free: 'any' })).every((v) => v === 'x' || v.length === 1)) throw new CalcError(`I cannot plot "${f}".`)
  return { reply: reply(fns.length > 1 ? 'Here are both curves.' : `Here is y = ${pretty(fns[0])}.`, [{ type: 'plot', fns }], fns.length === 1 ? [`Derivative of ${fns[0]}`, `Roots of ${fns[0]}`] : []), ctx }
}

const matrix: Rule = (raw, ctx) => {
  const m = raw.match(/\b(det(?:erminant)?|inverse|invert|transpose|rank|eigenvalues?|row reduce|rref)\b[^[]*(\[\s*\[.*\]\s*\])/i)
  if (!m) return null
  const cells = [...m[2].slice(1, -1).matchAll(/\[([^\]]+)\]/g)].map((r) => r[1].split(','))
  if (new Set(cells.map((r) => r.length)).size !== 1) throw new CalcError('Every row of the matrix needs the same number of entries.')
  const op = /^det/i.test(m[1]) ? 'det' : /^inv/i.test(m[1]) ? 'inv' : /^tr/i.test(m[1]) ? 'transpose' : /^rank/i.test(m[1]) ? 'rank' : /^eig/i.test(m[1]) ? 'eigen' : 'rref'
  return fromSolution(matrixOperation(op, readMatrix(cells)), ctx)
}

const statistics: Rule = (raw, ctx) => {
  const m = raw.match(/\b(mean|average|median|mode|standard deviation|std ?dev|variance|range|statistics|stats)\b\s*(?:of|for)?\s*:?\s*(.*)$/i)
  if (!m) return null
  const nums = [...wordsToNumbers(m[2]).matchAll(/-?\d+(?:\.\d+)?/g)].map((q) => Number(q[0]))
  if (nums.length < 2) return null
  const k = m[1].toLowerCase()
  const sol = statisticsSolution(nums, k)
  return fromSolution(sol, ctx, sol.answerText)
}
export function statisticsSolution(nums: number[], k = 'stats'): Solution {
  const s = describe(nums)
  const f = (x: number | null) => (x === null ? 'not defined' : String(Number(x.toPrecision(10))))
  const lead = /mean|average/.test(k) ? `The mean is ${f(s.mean)}.` : k === 'median' ? `The median is ${f(s.median)}.` : k === 'mode' ? (s.modes.length ? `The mode is ${s.modes.join(', ')}.` : 'Every value appears equally often, so there is no mode.') : /dev/.test(k) ? `The sample standard deviation is ${f(s.sdSample)}. For a whole population it is ${f(s.sdPop)}.` : k === 'variance' ? `The sample variance is ${f(s.varSample)}. For a whole population it is ${f(s.varPop)}.` : k === 'range' ? `The range is ${f(s.range)}.` : `Mean ${f(s.mean)}, median ${f(s.median)}, sample standard deviation ${f(s.sdSample)}.`
  const list = nums.slice(0, 12).join(' + ') + (nums.length > 12 ? ' + \\cdots' : '')
  return {
    title: 'Statistics', problemLatex: `\\{${nums.slice(0, 14).join(',\\ ')}${nums.length > 14 ? ',\\ \\ldots' : ''}\\}`, answerLatex: `\\bar{x} = ${f(s.mean)},\\quad \\text{median} = ${f(s.median)},\\quad s = ${s.sdSample === null ? '-' : f(Number(s.sdSample.toPrecision(6)))}`, answerText: lead, notes: s.outliers.length ? [`Possible outliers: ${s.outliers.join(', ')}.`] : [], verification: s.verification,
    methods: [{ name: 'By hand', steps: [{ title: 'Mean', detail: 'Add everything up and divide by how many there are.', latex: `\\frac{${list}}{${s.n}} = \\frac{${f(s.sum)}}{${s.n}} = ${f(s.mean)}` }, { title: 'Median', detail: 'Sort the values and take the middle one, or the average of the middle two.', latex: `${[...nums].sort((a, b) => a - b).slice(0, 14).join(',\\ ')} \\;\\to\\; ${f(s.median)}` }, { title: 'Spread', detail: 'Average the squared distances from the mean (dividing by n − 1 for a sample), then take the square root.', latex: `s = ${s.sdSample === null ? '\\text{undefined}' : f(s.sdSample)}` }] }],
  }
}

const conversion: Rule = (raw, ctx) => {
  const s = wordsToNumbers(raw)
  const m = s.match(/(?:convert\s+)?(-?\d[\d,]*(?:\.\d+)?)\s*([a-zµ°][a-zµ°²³/ ]*?)\s+(?:to|in|into|as)\s+([a-zµ°][a-zµ°²³/ ]*?)[?.!]*$/i)
  const how = s.match(/how many\s+([a-z][a-z²³/ ]*?)\s+(?:are |is )?(?:there )?in\s+(?:an? )?(-?\d[\d,]*(?:\.\d+)?)?\s*([a-z][a-z²³/ ]*?)[?.!]*$/i)
  const [n, a, b] = m ? [m[1], m[2], m[3]] : how ? [how[2] ?? '1', how[3], how[1]] : []
  if (!n || !a || !b || !findUnit(a) || !findUnit(b)) return null
  const sol = conversionSolution(Number(n.replace(/,/g, '')), a, b)
  return fromSolution(sol, ctx, sol.title)
}
export function conversionSolution(x: number, a: string, b: string): Solution {
  const from = findUnit(a)
  let to = findUnit(b)
  if (!from || !to) throw new CalcError(`I do not know the unit "${(from ? b : a).trim()}".`)
  if (from.category.id !== to.category.id) { to = from.category.units.map((u) => ({ unit: u, category: from.category })).find(({ unit }) => unit.symbol.toLowerCase() === b.trim().toLowerCase()) ?? null; if (!to) throw new CalcError(`${from.unit.name} measures ${from.category.name.toLowerCase()}, so it cannot be converted to ${b.trim()}.`) }
  const y = convert(x, from.unit, to.unit)
  const back = convert(y, to.unit, from.unit)
  const ok = Math.abs(back - x) <= 1e-9 * Math.max(1, Math.abs(x))
  return { title: `${showNumber(x)} ${from.unit.symbol} = ${showNumber(y)} ${to.unit.symbol}`, problemLatex: `${showNumber(x)}\\ \\text{${from.unit.symbol}}`, answerLatex: `${showNumber(y)}\\ \\text{${to.unit.symbol}}`, answerText: `${showNumber(y)} ${to.unit.symbol}`, notes: [],
    methods: [{ name: 'Conversion factor', steps: from.unit.offset === undefined ? [{ title: `One ${from.unit.name.toLowerCase()} in ${to.unit.symbol}`, latex: `1\\ \\text{${from.unit.symbol}} = ${showNumber(convert(1, from.unit, to.unit))}\\ \\text{${to.unit.symbol}}` }, { title: 'Multiply', latex: `${showNumber(x)} \\times ${showNumber(convert(1, from.unit, to.unit))} = ${showNumber(y)}` }] : [{ title: 'Shift and scale', detail: 'Temperature scales start from different zeros, so the conversion adds an offset as well as multiplying.', latex: `${showNumber(x)}\\,\\text{${from.unit.symbol}} = ${showNumber(y)}\\,\\text{${to.unit.symbol}}` }] }],
    verification: { status: ok ? 'verified' : 'partial', summary: 'Converting the answer back gives the original value.', checks: [{ label: 'Convert back', value: `${showNumber(back)} ${from.unit.symbol}`, ok }] } }
}

/* -------------------------------------------------------------------- money */

const REQUIRED: Record<string, string[]> = { compound: ['p', 'r', 't'], simple: ['p', 'r', 't'], emi: ['p', 'r', 't'], mortgage: ['h', 'r', 't'], sip: ['p', 'r', 't'], growth: ['p', 'r', 't'], roi: ['c', 'v'], discount: ['p', 'd'], profit: ['c', 's'], tax: ['i'] }
const OPTIONAL: Record<string, Record<string, number>> = { compound: { n: 1 }, emi: { x: 0 }, sip: { g: 0 }, mortgage: { d: 20, tax: 0, ins: 0 }, growth: { c: 0, f: 0 }, roi: { t: 1 }, discount: { e: 0, x: 0 }, profit: { q: 1, f: 0 } }

function fill(id: string, values: Record<string, number>, raw: string, only?: string[]): Record<string, number> {
  const a = amounts(raw)
  const need = (only ?? REQUIRED[id]).filter((k) => !(k in values))
  const kind = (k: string) => tool(id).fields.find((f) => f.id === k)!.kind
  for (const k of need) {
    if (kind(k) === 'percent' && a.percents.length) values[k] = a.percents.shift()!
    else if (kind(k) === 'years' && a.years !== null) { values[k] = a.years; a.years = null }
    else if (kind(k) === 'money' && a.money.length) values[k] = a.money.shift()!
  }
  // A bare number answers whatever was asked for.
  const left = need.filter((k) => !(k in values))
  if (only && left.length === need.length && a.money.length) values[left[0]] = a.money.shift()!
  else if (only && left.length && a.money.length && left.length === 1) values[left[0]] = a.money.shift()!
  if (id === 'compound' && freq(raw)) values.n = freq(raw)
  if (id === 'roi' && a.years !== null) values.t = a.years
  if (id === 'mortgage' && a.percents.length) values.d = a.percents.shift()!
  return values
}
function complete(id: string, values: Record<string, number>, ctx: Context, o: AskOptions): Out {
  const missing = REQUIRED[id].filter((k) => !(k in values))
  const t = tool(id)
  if (missing.length) {
    const names = missing.map((k) => t.fields.find((f) => f.id === k)!.label.toLowerCase())
    const got = Object.keys(values).length > 0
    return { reply: reply(`${got ? 'Got it. I still need' : `To work out ${id === 'emi' ? 'your EMI' : t.name.toLowerCase()}, I need`} the ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]}.`, [], got ? [] : [id === 'emi' || id === 'mortgage' ? '10 lakh at 9% for 10 years' : id === 'sip' ? '10,000 at 12% for 15 years' : id === 'roi' ? '100,000 and 150,000' : '50,000 at 8% for 5 years'].filter(() => !['discount', 'tax', 'profit'].includes(id))), ctx: { ...ctx, pending: { toolId: id, values, missing } } }
  }
  return fromFinance(id, { ...OPTIONAL[id], ...values }, ctx, o)
}
const finance: Rule = (raw, ctx, o) => {
  const t = raw.toLowerCase()
  const id = /\bcompound(?:ed)?\b|\bfixed deposit\b|\bfd\b/.test(t) ? 'compound' : /\bsimple interest\b/.test(t) ? 'simple' : /\bmortgage|home loan with/.test(t) ? 'mortgage' : /\bemi\b|\bloan\b|\bmonthly (?:payment|instal)/.test(t) ? 'emi' : /\bsip\b|(?:invest|save|saving).*(?:every|each|per|a) month|monthly invest/.test(t) ? 'sip' : /\broi\b|return on investment/.test(t) ? 'roi' : /\bincome tax\b/.test(t) ? 'tax' : /\bdiscount\b|\d\s*%\s*off\b/.test(t) ? 'discount' : /\b(?:interest on)\b/.test(t) ? 'simple' : null
  if (!id) return null
  return complete(id, fill(id, {}, raw), ctx, o)
}

const percentages: Rule = (raw, ctx, o) => {
  const s = wordsToNumbers(raw).replace(/\bper\s*cent\b|\bpercent\b/gi, '%').replace(/(\d),(?=\d{2,3}\b)/g, '$1').replace(/[₹$€£]/g, '')
  const N = '(-?\\d+(?:\\.\\d+)?)'
  let m = s.match(new RegExp(`${N}\\s*%\\s*of\\s*${N}(?![\\d.]*\\s*[-+*/^])`, 'i'))
  if (m && !/what\s*%/i.test(s) && /^\D*[\d.]+\s*%\s*of\s*[\d.]+\W*$/i.test(s)) return fromExpression(`${m[1]}% * ${m[2]}`, ctx, o, 'standard', `${m[1]}% of ${m[2]} is ${evaluate(`${m[1]}% * ${m[2]}`).text}.`)
  m = s.match(new RegExp(`(increase|raise|add|decrease|reduce|cut)\\s+${N}\\s+by\\s+${N}\\s*%`, 'i'))
  if (m) { const up = /inc|rai|add/i.test(m[1]); const e = `${m[2]} ${up ? '+' : '-'} ${m[3]}%`; return fromExpression(e, ctx, o, 'standard', `${m[2]} ${up ? 'increased' : 'reduced'} by ${m[3]}% is ${evaluate(e).text}.`) }
  m = s.match(new RegExp(`(?:what|which)\\s*(?:%|percentage)\\s*of\\s*${N}\\s*is\\s*${N}`, 'i'))
  const flip = s.match(new RegExp(`${N}\\s*is\\s*what\\s*(?:%|percentage)\\s*of\\s*${N}`, 'i'))
  if (m || flip) { const [part, all] = m ? [m[2], m[1]] : [flip![1], flip![2]]; const e = `${part} / ${all} * 100`; return fromExpression(e, ctx, o, 'standard', `${part} is ${evaluate(e).text}% of ${all}.`) }
  m = s.match(new RegExp(`(?:%|percentage)\\s*(?:change|increase|decrease|difference)\\s*(?:from|between)\\s*${N}\\s*(?:to|and)\\s*${N}`, 'i'))
  if (m) { const e = `(${m[2]} - ${m[1]}) / ${m[1]} * 100`; const r = evaluate(e); return fromExpression(e, ctx, o, 'standard', `Going from ${m[1]} to ${m[2]} is ${r.number! < 0 ? 'a decrease' : 'an increase'} of ${r.text.replace('-', '')}%.`) }
  return null
}

const sequences: Rule = (raw, ctx) => {
  const m = raw.match(/\b(?:next|sequence|pattern|series)\b[^\d-]*((?:-?\d+(?:[./]\d+)?\s*[,;]\s*){2,}-?\d+(?:[./]\d+)?)/i)
  return m ? fromSolution(sequence(m[1]), ctx) : null
}

const equation: Rule = (raw, ctx, o) => {
  const s = toMath(strip(raw)).replace(/^(?:the\s+)?(?:equations?|system)\s*:?\s*/i, '').replace(/^for\s+[a-z]\s*:?\s*(?:in|when|if|,)?\s*/i, '')
  if (!s.includes('=')) return null
  const want = raw.match(/\bfor\s+([a-z])\b/i)?.[1]
  const body = s.replace(/\s+for\s+[a-z](?:\s*,?\s*(?:and\s+)?[a-z])*\s*$/i, '').replace(/^\s*if\s+/i, '')
  const parts = body.split(/\s*(?:;|\n|\band\b|,(?=[^,]*=))\s*/).filter(Boolean)
  return fromSolution(parts.length > 1 ? solveSystem(parts, o.vars) : solveEquation(body, want && freeSymbols(parse(body.split('=')[0], { free: 'any' })).concat(freeSymbols(parse(body.split('=')[1] || '0', { free: 'any' }))).includes(want) ? want : undefined, o.vars), ctx)
}

const arithmetic: Rule = (raw, ctx, o) => {
  const s = toMath(strip(raw)).replace(/^(?:the\s+)/i, '')
  if (!/\d|\bpi\b|π|\be\b/.test(s)) return null
  // Leftover English means this was not understood. Guessing here is how calculators end up lying.
  const words = s.replace(/\b(?:sqrt|cbrt|sinh?|cosh?|tanh?|sec|csc|cot|asin|acos|atan|ln|log2?|exp|abs|nCr|nPr|gcd|lcm|min|max|mod|pi|phi|floor|ceil|round|det|inv|mean|median|root|of|i|e|deg)\b/gi, '').match(/[a-z]{2,}/gi)
  if (words?.some((w) => !(w in o.vars))) return null
  try {
    return fromExpression(s, ctx, o)
  } catch (e) {
    const names = (() => { try { return freeSymbols(parse(s, { free: 'any' })) } catch { return [] } })()
    if (names.length === 1 && names[0].length === 1) return fromSolution(expandPolynomial(s), ctx, `That is an expression in ${names[0]}, so there is no single value. Simplified: ${pretty(expandPolynomial(s).answerText)}.`)
    throw e
  }
}

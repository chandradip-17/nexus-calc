/** The only way a language model gets a number into an answer: these calls into the engine. */
import { z } from 'zod'
import { CalcError, evaluate } from '../engine/core.ts'
import { explain } from '../engine/explain.ts'
import { differentiate, integrate, limit, sumSeries } from '../engine/calculus.ts'
import { expandPolynomial, factorPolynomial, solveEquation, solveSystem } from '../engine/solve.ts'
import { runTool as runFinance, tool as financeTool, TOOLS as FINANCE } from '../engine/finance.ts'
import { discover } from '../engine/formulas.ts'
import { matrixOperation, readMatrix } from '../engine/linalg.ts'
import { parsePlot } from '../engine/graph.ts'
import type { Solution } from '../engine/types.ts'
import { conversionSolution, statisticsSolution } from './local.ts'
import type { Card } from './types.ts'

export interface ToolSpec { name: string; description: string; schema: Record<string, unknown> }
export interface ToolOutcome { ok: boolean; content: string; cards: Card[] }

const expr = z.string().min(1).max(500)
const def = <S extends z.ZodType>(name: string, description: string, schema: S, run: (a: z.infer<S>) => { data: unknown; cards: Card[] }) => ({ name, description, schema, run: run as (a: unknown) => { data: unknown; cards: Card[] } })
const brief = (s: Solution) => ({ data: { answer: s.answerText, decimal: s.approx, methods: s.methods.map((m) => ({ name: m.name, steps: m.steps.map((t) => [t.title, t.detail, t.latex].filter(Boolean).join(' | ')) })), check: s.verification.summary, status: s.verification.status, notes: s.notes }, cards: [{ type: 'solution', solution: s } as Card] })

const DEFS = [
  def('calculate', 'Evaluate one numeric expression exactly. Syntax: + - * / ^ ! %, sqrt(), sin(), ln(), log() (base 10), log(x, b), nCr(n, k), pi, e, i. No variables. Angles follow the angle field.', z.object({ expression: expr, angle: z.enum(['deg', 'rad']).default('deg') }), ({ expression, angle }) => {
    const r = evaluate(expression, { angle })
    return { data: { result: r.text, exact: r.exact?.text, check: r.verification.summary, status: r.verification.status, notes: r.notes }, cards: [{ type: 'evaluation', result: r, explanation: explain(expression, { angle }) }] }
  }),
  def('solve', 'Solve one equation or a system of equations. Give each equation as its own string, such as "2x + 5 = 15".', z.object({ equations: z.array(expr).min(1).max(6), variable: z.string().max(12).optional() }), (a) => brief(a.equations.length === 1 ? solveEquation(a.equations[0], a.variable) : solveSystem(a.equations))),
  def('differentiate', 'Differentiate an expression.', z.object({ expression: expr, variable: z.string().max(12).optional(), order: z.number().int().min(1).max(4).default(1) }), (a) => brief(differentiate(a.expression, a))),
  def('integrate', 'Integrate an expression. Give both from and to for a definite integral; "inf" is allowed.', z.object({ expression: expr, variable: z.string().max(12).optional(), from: z.string().max(60).optional(), to: z.string().max(60).optional() }), (a) => brief(integrate(a.expression, a))),
  def('limit', 'Find a limit.', z.object({ expression: expr, to: z.string().max(60), side: z.enum(['left', 'right', 'both']).default('both') }), (a) => brief(limit(a.expression, a.to, { side: a.side }))),
  def('sum_series', 'Add a series. to may be "inf".', z.object({ term: expr, from: z.string().max(12), to: z.string().max(12), variable: z.string().max(12).default('k') }), (a) => brief(sumSeries(a.term, a.from, a.to, a.variable))),
  def('rewrite', 'Factor or expand a polynomial.', z.object({ operation: z.enum(['factor', 'expand']), expression: expr }), (a) => brief(a.operation === 'factor' ? factorPolynomial(a.expression) : expandPolynomial(a.expression))),
  def('matrix', 'One operation on a matrix, given as rows of numbers or fractions written as strings.', z.object({ operation: z.enum(['det', 'inv', 'transpose', 'rref', 'rank', 'eigen']), rows: z.array(z.array(z.string().max(40)).min(1).max(6)).min(1).max(6) }), (a) => brief(matrixOperation(a.operation, readMatrix(a.rows)))),
  def('finance', `Money calculations. Percent values are whole percents (8 means 8%), time is in years. Values by tool: ${FINANCE.map((t) => `${t.id} (${t.fields.map((f) => `${f.id}=${f.label}`).join(', ')})`).join('; ')}. Ask the user for amounts they have not given; never assume them.`, z.object({ tool: z.enum(FINANCE.map((t) => t.id) as [string, ...string[]]), values: z.record(z.string(), z.number()) }), (a) => {
    const t = financeTool(a.tool)
    const unknown = Object.keys(a.values).filter((k) => !t.fields.some((f) => f.id === k))
    if (unknown.length) throw new CalcError(`${t.name} has no value called ${unknown.join(', ')}.`)
    const result = runFinance(a.tool, a.values)
    return { data: { headline: result.headline, rows: result.rows, used: { ...Object.fromEntries(t.fields.map((f) => [f.label, a.values[f.id] ?? f.initial])) }, check: result.verification.summary }, cards: [{ type: 'finance', toolId: a.tool, name: t.name, values: { ...Object.fromEntries(t.fields.map((f) => [f.id, f.initial])), ...a.values }, result }] }
  }),
  def('statistics', 'Summary statistics for a list of numbers.', z.object({ data: z.array(z.number()).min(1).max(500) }), (a) => brief(statisticsSolution(a.data))),
  def('convert_units', 'Convert between units of length, mass, temperature, area, volume, speed, time, data, energy, pressure or angle. Not currencies.', z.object({ value: z.number(), from: z.string().max(40), to: z.string().max(40) }), (a) => brief(conversionSolution(a.value, a.from, a.to))),
  def('plot', 'Show the user a graph of up to four functions of x.', z.object({ functions: z.array(expr).min(1).max(4) }), (a) => { a.functions.forEach((f) => parsePlot(f)); return { data: { shown: a.functions }, cards: [{ type: 'plot', fns: a.functions }] } }),
  def('find_formula', 'Look up named formulas and what they mean.', z.object({ query: z.string().max(200) }), (a) => { const f = discover(a.query, 3); return { data: f.map((q) => ({ name: q.name, latex: q.latex, meaning: q.plain, why: q.why })), cards: f.length ? [{ type: 'formula', ids: f.map((q) => q.id) }] : [] } }),
]

export const TOOL_SPECS: ToolSpec[] = DEFS.map((d) => {
  const { $schema: _, ...schema } = z.toJSONSchema(d.schema, { io: 'input' }) as Record<string, unknown>
  return { name: d.name, description: d.description, schema }
})

export function callTool(name: string, input: unknown): ToolOutcome {
  const d = DEFS.find((q) => q.name === name)
  if (!d) return { ok: false, content: `There is no tool called ${name}.`, cards: [] }
  const parsed = d.schema.safeParse(input)
  if (!parsed.success) return { ok: false, content: `Invalid input: ${z.prettifyError(parsed.error)}`, cards: [] }
  try {
    const r = d.run(parsed.data)
    return { ok: true, content: JSON.stringify(r.data), cards: r.cards }
  } catch (e) {
    // Engine errors are written for people, and tell the model what to change.
    return { ok: false, content: e instanceof CalcError ? e.message : 'The engine could not process that input.', cards: [] }
  }
}

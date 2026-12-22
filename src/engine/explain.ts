/** Turns one calculation into the sequence of small ones a person would do by hand. */
import { big, compile, evaluate, formatBig, identify, parse, toLatex, unwrap } from './core.ts'
import { pretty } from './print.ts'
import type { Angle, Node } from './core.ts'
import type { Step } from './types.ts'

export type Level = 'standard' | 'simple'
interface Phrase { title: string; standard: string; simple: string }

function phrase(n: Node, a: string[], angle: Angle): Phrase {
  const p = (title: string, standard: string, simple = standard): Phrase => ({ title, standard, simple })
  if (n.type === 'OperatorNode') {
    switch (n.fn) {
      case 'add': return p('Add', `Add ${a[1]} to ${a[0]}.`, `Put ${a[0]} and ${a[1]} together.`)
      case 'subtract': return p('Subtract', `Take ${a[1]} away from ${a[0]}.`, `Start with ${a[0]} and remove ${a[1]}.`)
      case 'multiply': return p('Multiply', `Multiply ${a[0]} by ${a[1]}. Multiplication comes before adding and subtracting.`, `Think of ${a[0]} groups with ${a[1]} in each. We do this before adding or taking away.`)
      case 'divide': return p('Divide', `Divide ${a[0]} by ${a[1]}.`, `Share ${a[0]} equally into ${a[1]} parts and see how much is in one part.`)
      case 'pow': return p('Work out the power', `Raise ${a[0]} to the power ${a[1]}. Powers come before multiplying.`, /^[2-5]$/.test(a[1]) ? `The small ${a[1]} says how many copies of ${a[0]} to multiply: ${Array(Number(a[1])).fill(a[0]).join(' × ')}.` : `Multiply ${a[0]} by itself, as many times as the small number says.`)
      case 'mod': return p('Find the remainder', `Divide ${a[0]} by ${a[1]} and keep only what is left over.`)
      case 'unaryMinus': return p('Make it negative', `Flip the sign of ${a[0]}.`)
    }
  }
  const unit = angle === 'deg' ? '°' : ' radians'
  switch (n.fn?.name) {
    case 'sin': case 'cos': case 'tan': {
      const name = { sin: 'sine', cos: 'cosine', tan: 'tangent' }[n.fn.name as 'sin']
      const what = { sin: 'how high', cos: 'how far across', tan: 'how steep' }[n.fn.name as 'sin']
      return p(`Find the ${name}`, `Take the ${name} of ${a[0]}${unit}.`, `Picture a wheel of radius 1 turned by ${a[0]}${unit}. The ${name} tells you ${what} ${n.fn.name === 'tan' ? 'the spoke is' : 'the point on the rim is'}.`)
    }
    case 'asin': case 'acos': case 'atan': return p('Go back to the angle', `Find the angle whose ${{ asin: 'sine', acos: 'cosine', atan: 'tangent' }[n.fn.name as 'asin']} is ${a[0]}. The answer is in ${angle === 'deg' ? 'degrees' : 'radians'}.`)
    case 'sqrt': return p('Take the square root', `Find the number that gives ${a[0]} when squared.`, `Which number times itself makes ${a[0]}?`)
    case 'cbrt': return p('Take the cube root', `Find the number that gives ${a[0]} when cubed.`, `Which number, used three times in a multiplication, makes ${a[0]}?`)
    case 'log': return n.args.length === 2 ? p('Take the logarithm', `Find the power of ${a[1]} that gives ${a[0]}.`) : p('Take the natural logarithm', `Find the power of e that gives ${a[0]}.`, `e is about 2.718. This asks: what power of e makes ${a[0]}?`)
    case 'log10': return p('Take the logarithm', `Find the power of 10 that gives ${a[0]}.`, `How many tens must be multiplied to reach ${a[0]}?`)
    case 'exp': return p('Raise e to a power', `Raise e to the power ${a[0]}.`)
    case 'factorial': return p('Work out the factorial', `Multiply every whole number from ${a[0]} down to 1.`, `This counts the ways to arrange ${a[0]} different things in a line.`)
    case 'percent': return p('Turn the percentage into a decimal', `${a[0]}% means ${a[0]} out of 100.`)
    case 'percentOf': return p('Find the percentage', `Work out ${a[0]}% of ${a[1]}.`, `Split ${a[1]} into 100 equal pieces and take ${a[0]} of them.`)
    case 'abs': return p('Take the size', `Drop the sign of ${a[0]}.`, `How far is ${a[0]} from zero?`)
    case 'combinations': return p('Count the selections', `Count the ways to choose ${a[1]} from ${a[0]} when order does not matter.`)
    case 'permutations': return p('Count the arrangements', `Count the ways to line up ${a[1]} chosen from ${a[0]}.`)
    default: return p(`Apply ${n.fn?.name ?? 'the operation'}`, `Evaluate ${n.fn?.name ?? 'this part'}.`)
  }
}

export interface Explanation { steps: Step[]; intro: string; outro: string }

export function explain(input: string, opts: { angle?: Angle; level?: Level; vars?: Record<string, string> } = {}): Explanation {
  const angle = opts.angle ?? 'rad'
  const level = opts.level ?? 'standard'
  const result = evaluate(input, { angle, vars: opts.vars })
  const B = big()
  const steps: Step[] = []
  let whole: Node = strip(parse(input, { vars: opts.vars }))
  if (result.kind !== 'real') {
    return { intro: `This asks for ${result.expression}.`, steps: [{ title: 'Evaluate', latex: `${result.latex} = ${result.resultLatex}` }], outro: result.notes[0] ?? '' }
  }
  const val = (n: Node) => compile(n, 'k64', angle)()
  const leaf = (n: Node): boolean => n.type === 'ConstantNode' || (n.type === 'SymbolNode') || (n.type === 'OperatorNode' && n.fn === 'unaryMinus' && n.args[0].type === 'ConstantNode')
  const say = (n: Node) => (n.type === 'SymbolNode' ? ({ pi: 'π', phi: 'φ', tau: 'τ' } as Record<string, string>)[n.name] ?? n.name : n.type === 'OperatorNode' ? `-${short(String(n.args[0].value))}` : short(String(n.value)))
  const short = (s: string) => formatBig(B.bignumber(s) as never, 8)

  /** Innermost, highest-priority, leftmost operation whose inputs are all plain numbers. */
  const next = (n: Node, depth = 0): { n: Node; score: number } | null => {
    if (leaf(n)) return null
    const kids = (n.args as Node[]).map((k) => next(k, depth + 1)).filter((k) => k !== null)
    if (kids.length) return kids.reduce((a, b) => (b.score > a.score ? b : a))
    const rank = n.type === 'FunctionNode' ? 4 : ({ pow: 3, unaryMinus: 3, multiply: 2, divide: 2, mod: 2 } as Record<string, number>)[n.fn] ?? 1
    return { n, score: rank * 100 + depth }
  }
  for (let guard = 0; guard < 40; guard++) {
    const hit = next(whole)
    if (!hit) break
    const v = val(hit.n)
    if (!B.isBigNumber(v)) break
    const ph = phrase(hit.n, hit.n.args.map(say), angle)
    const id = identify(v)
    const shown = formatBig(v, 8)
    const exact = B.bignumber(shown) as typeof v
    const approx = !v.minus(exact).abs().lte(v.abs().times('1e-40'))
    const value: Node = v.isNegative() ? new B.OperatorNode('-', 'unaryMinus', [new B.ConstantNode(v.abs() as never)]) : new B.ConstantNode(v as never)
    const before = hit.n.fn?.name === 'percentOf' ? `${toLatex(rounded(hit.n))} \\text{ of } ${toLatex(rounded(hit.n.args[1]))}` : toLatex(rounded(hit.n))
    whole = whole === hit.n ? value : whole.transform((q: Node) => (q === hit.n ? value : q))
    const done = leaf(whole)
    steps.push({
      title: ph.title, detail: ph[level],
      latex: `${before} ${approx ? '\\approx' : '='} ${id && approx ? `${id.latex} \\approx ` : ''}${shown}${done ? '' : ` \\quad\\Rightarrow\\quad ${toLatex(rounded(whole))}`}`,
    })
  }
  const n = steps.length
  return {
    intro: n === 0 ? 'There is nothing to work out here. This is already a single value.' : level === 'simple' ? `We will break this into ${n} small step${n > 1 ? 's' : ''} and do one at a time.` : `The order of operations gives ${n} step${n > 1 ? 's' : ''}: functions and powers, then × and ÷, then + and −.`,
    steps, outro: `So ${pretty(result.expression)} = ${result.text}${result.exact ? `, which is exactly ${result.exact.text.length < 40 ? result.exact.text : 'a whole number too long to show here'}` : ''}.`,
  }
}
function strip(n: Node): Node { return unwrap(n).transform((q: Node) => (q.type === 'ParenthesisNode' ? unwrap(q) : q)) }
/** Long working values are shortened for reading; the maths keeps all 64 digits. */
function rounded(n: Node): Node {
  const B = big()
  return n.transform((q: Node) => (q.type === 'ConstantNode' && B.isBigNumber(q.value) ? new B.ConstantNode(B.bignumber(formatBig(q.value, 8)) as never) : q))
}

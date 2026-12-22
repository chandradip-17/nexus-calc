/** Renders expression trees as plain text (always re-parseable) and as LaTeX. */

// mathjs node classes belong to the instance that parsed them, so the tree is handled structurally.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Node = any

export const isConst = (n: Node): boolean => n.type === 'ConstantNode'
export const unwrap = (n: Node): Node => (n.type === 'ParenthesisNode' ? unwrap(n.content) : n)

const PREC: Record<string, number> = {
  '==': 0, '<': 0, '>': 0, '<=': 0, '>=': 0,
  '+': 1, '-': 1, '*': 2, '/': 2, mod: 2, neg: 3, '^': 4, '!': 5, atom: 9,
}

function prec(n: Node): number {
  if (n.type === 'OperatorNode') {
    if (n.fn === 'unaryMinus' || n.fn === 'unaryPlus') return PREC.neg
    return PREC[n.op] ?? 0
  }
  if (isConst(n) && String(n.value).startsWith('-')) return PREC.neg
  if (n.type === 'FunctionNode' && (n.fn.name === 'percent' || n.fn.name === 'percentOf' || n.fn.name === 'factorial')) return PREC['!']
  return PREC.atom
}

const TEXT_NAMES: Record<string, string> = { log: 'ln', log10: 'log', combinations: 'nCr', permutations: 'nPr' }

const num = (v: unknown): string => {
  const s = String(v)
  return s
}

export function toText(node: Node): string {
  const n = unwrap(node)
  const wrap = (c: Node, min: number, strict = false) => {
    const u = unwrap(c)
    const p = prec(u)
    return p < min || (strict && p === min) ? `(${toText(u)})` : toText(u)
  }
  switch (n.type) {
    case 'ConstantNode': return num(n.value)
    case 'SymbolNode': return n.name
    case 'ArrayNode': return `[${n.items.map(toText).join(', ')}]`
    case 'FunctionNode': {
      const f: string = n.fn.name
      if (f === 'percent' || f === 'percentOf') return `${wrap(n.args[0], PREC['!'])}%`
      if (f === 'factorial') return `${wrap(n.args[0], PREC['!'])}!`
      const name = f === 'log' && n.args.length === 2 ? 'log' : TEXT_NAMES[f] ?? f
      return `${name}(${n.args.map(toText).join(', ')})`
    }
    case 'OperatorNode': {
      const [a, b] = n.args
      if (n.fn === 'unaryMinus') return `-${wrap(a, PREC['*'])}`
      if (n.fn === 'unaryPlus') return toText(a)
      if (n.op === '^') return toText(b) === '1 / 2' ? `sqrt(${toText(a)})` : `${wrap(a, PREC['^'], true)}^${wrap(b, PREC['^'])}`
      if (n.op === '+' && isNegative(b)) return `${wrap(a, 1)} - ${wrap(negated(b), 1, true)}`
      const p = PREC[n.op] ?? 0
      const right = prec(unwrap(b)) === PREC.neg ? `(${toText(b)})` : wrap(b, p, n.op !== '+')
      if (n.op === '*') {
        const l = wrap(a, 2)
        return coefficientJoin(a, b) ? `${l}${right}` : `${l} * ${right}`
      }
      if (n.op === '/') return `${wrap(a, 2)} / ${right}`
      return `${wrap(a, p)} ${n.op} ${right}`
    }
    default: return n.toString()
  }
}

const isNegative = (x: Node): boolean => {
  const n = unwrap(x)
  return (n.type === 'OperatorNode' && n.fn === 'unaryMinus') || (isConst(n) && String(n.value).startsWith('-')) ||
    (n.type === 'OperatorNode' && n.op === '*' && isConst(unwrap(n.args[0])) && String(unwrap(n.args[0]).value).startsWith('-'))
}
/** Only called when isNegative is true; returns the positive counterpart as a lightweight node. */
function negated(x: Node): Node {
  const n = unwrap(x)
  if (n.type === 'OperatorNode' && n.fn === 'unaryMinus') return n.args[0]
  if (isConst(n)) return { type: 'ConstantNode', value: String(n.value).slice(1) }
  return { type: 'OperatorNode', op: '*', fn: 'multiply', implicit: n.implicit, args: [negated(n.args[0]), n.args[1]] }
}

/** 2x and 3(x+1), but 2 × 3 */
function coefficientJoin(a: Node, b: Node): boolean {
  const l = unwrap(a)
  const r = unwrap(b)
  if (!isConst(l) || /e/i.test(String(l.value))) return false
  if (r.type === 'SymbolNode') return !/^e\d?$/i.test(r.name)
  if (r.type === 'FunctionNode') return !['percent', 'percentOf', 'factorial'].includes(r.fn.name)
  if (r.type === 'OperatorNode' && r.op === '^') {
    const base = unwrap(r.args[0])
    return (base.type === 'SymbolNode' && !/^e/i.test(base.name)) || base.type === 'FunctionNode' || (base.type === 'OperatorNode' && prec(base) <= 2)
  }
  return r.type === 'OperatorNode' && (r.op === '+' || r.op === '-') && r.args.length === 2
}

const GREEK = new Set(['alpha', 'beta', 'gamma', 'delta', 'theta', 'lambda', 'mu', 'sigma', 'omega', 'pi', 'phi', 'tau', 'rho'])
const TEX_FN: Record<string, string> = {
  sin: '\\sin', cos: '\\cos', tan: '\\tan', sec: '\\sec', csc: '\\csc', cot: '\\cot',
  asin: '\\sin^{-1}', acos: '\\cos^{-1}', atan: '\\tan^{-1}',
  sinh: '\\sinh', cosh: '\\cosh', tanh: '\\tanh', log: '\\ln', log10: '\\log_{10}', log2: '\\log_{2}',
  det: '\\det', gcd: '\\gcd', min: '\\min', max: '\\max', arg: '\\arg',
}

export function numberLatex(s: string): string {
  const m = s.match(/^(-?[\d.,]+)e([+-]?\d+)$/i)
  if (m) return `${m[1]} \\times 10^{${Number(m[2])}}`
  return s.replace(/,/g, '{,}')
}

export const symbolLatex = (name: string): string => {
  if (name === 'Infinity') return '\\infty'
  if (GREEK.has(name)) return name === 'phi' ? '\\varphi' : `\\${name}`
  const m = name.match(/^([a-zA-Z])_?(\d+)$/)
  if (m) return `${m[1]}_{${m[2]}}`
  return name.length === 1 ? name : `\\mathrm{${name.replace(/_/g, '\\_')}}`
}

export function toLatex(node: Node): string {
  const n = unwrap(node)
  const paren = (s: string) => `\\left(${s}\\right)`
  const wrap = (c: Node, min: number, strict = false) => {
    const u = unwrap(c)
    const p = prec(u)
    return p < min || (strict && p === min) ? paren(toLatex(u)) : toLatex(u)
  }
  switch (n.type) {
    case 'ConstantNode': return numberLatex(num(n.value))
    case 'SymbolNode': return symbolLatex(n.name)
    case 'ArrayNode': {
      const rows = n.items.map((r: Node) => (r.type === 'ArrayNode' ? r.items.map(toLatex).join(' & ') : toLatex(r)))
      const matrix = n.items.some((r: Node) => r.type === 'ArrayNode')
      return `\\begin{bmatrix}${rows.join(matrix ? ' \\\\ ' : ' & ')}\\end{bmatrix}`
    }
    case 'FunctionNode': {
      const f: string = n.fn.name
      const a = n.args
      if (f === 'sqrt') return `\\sqrt{${toLatex(a[0])}}`
      if (f === 'cbrt') return `\\sqrt[3]{${toLatex(a[0])}}`
      if (f === 'nthRoot') return `\\sqrt[${a[1] ? toLatex(a[1]) : 2}]{${toLatex(a[0])}}`
      if (f === 'abs') return `\\left|${toLatex(a[0])}\\right|`
      if (f === 'exp') return `e^{${toLatex(a[0])}}`
      if (f === 'factorial') return `${wrap(a[0], 5)}!`
      if (f === 'percent' || f === 'percentOf') return `${wrap(a[0], 5)}\\%`
      if (f === 'combinations') return `\\binom{${toLatex(a[0])}}{${toLatex(a[1])}}`
      if (f === 'permutations') return `{}^{${toLatex(a[0])}}P_{${toLatex(a[1])}}`
      if (f === 'floor') return `\\left\\lfloor ${toLatex(a[0])}\\right\\rfloor`
      if (f === 'ceil') return `\\left\\lceil ${toLatex(a[0])}\\right\\rceil`
      if (f === 'log' && a.length === 2) return `\\log_{${toLatex(a[1])}}${paren(toLatex(a[0]))}`
      return `${TEX_FN[f] ?? `\\operatorname{${f}}`}${paren(a.map(toLatex).join(', '))}`
    }
    case 'OperatorNode': {
      const [a, b] = n.args
      if (n.fn === 'unaryMinus') return `-${wrap(a, 2)}`
      if (n.fn === 'unaryPlus') return toLatex(a)
      if (n.op === '/') return `\\frac{${toLatex(a)}}{${toLatex(b)}}`
      if (n.op === '^') {
        const base = unwrap(a)
        const e = unwrap(b)
        if (e.type === 'OperatorNode' && e.op === '/' && String(unwrap(e.args[0]).value) === '1' && isConst(unwrap(e.args[1]))) {
          const k = String(unwrap(e.args[1]).value)
          return k === '2' ? `\\sqrt{${toLatex(base)}}` : `\\sqrt[${k}]{${toLatex(base)}}`
        }
        if (base.type === 'FunctionNode' && /^(sin|cos|tan|sec|csc|cot|sinh|cosh|tanh)$/.test(base.fn.name)) {
          return `${TEX_FN[base.fn.name]}^{${toLatex(e)}}${paren(toLatex(base.args[0]))}`
        }
        const simple = base.type === 'SymbolNode' || (isConst(base) && prec(base) === PREC.atom)
        return `${simple ? toLatex(base) : paren(toLatex(base))}^{${toLatex(e)}}`
      }
      if (n.op === '+' && isNegative(b)) return `${wrap(a, 1)} - ${wrap(negated(b), 1, true)}`
      if (n.op === '+') return `${wrap(a, 1)} + ${wrap(b, 1)}`
      if (n.op === '-') return `${wrap(a, 1)} - ${wrap(b, 1, true)}`
      if (n.op === '*') {
        const l = isFraction(a) ? toLatex(a) : wrap(a, 2)
        const r = isFraction(b) ? toLatex(b) : wrap(b, 2, unwrap(b).op !== '*')
        if (r === '\\mathrm{deg}') return `${l}^{\\circ}`
        if (/^\d+(\.\d+)?$/.test(l) && /^([a-zA-Z]|\\(left|pi|sqrt|sin|cos|tan|ln|log|varphi))/.test(r)) return `${l}${r}`
        if (/^-/.test(r)) return `${l}${paren(r)}`
        const tail = /^[\d-]/.test(r) || (/[\d}%]$/.test(l) && /^\\frac/.test(r))
        return tail ? `${l} \\times ${/^-/.test(r) ? paren(r) : r}` : `${l}\\,${r}`
      }
      if (n.op === 'mod') return `${wrap(a, 2)} \\bmod ${wrap(b, 2, true)}`
      return `${toLatex(a)} ${n.op === '==' ? '=' : n.op} ${toLatex(b)}`
    }
    default: return n.toTex()
  }
}

const isFraction = (x: Node) => {
  const n = unwrap(x)
  return n.type === 'OperatorNode' && n.op === '/'
}

/** For showing plain-text maths to people; not re-parseable. */
export const pretty = (t: string): string => t.replace(/ ?\* ?/g, ' × ').replace(/(^|[\s(=])-(?=[\d\w√π(])/g, '$1−').replace(/ - /g, ' − ').replace(/\bpi\b/g, 'π').replace(/sqrt\((\w+)\)/g, '√$1')
  .replace(/(\d)\s*deg\b/g, '$1°').replace(/\^(-?\d+)(?![\d.\/])/g, (_, d: string) => [...d].map((c) => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(c)]).join(''))

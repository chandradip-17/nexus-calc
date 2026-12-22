/** Turns what people type, paste or say into the grammar the parser accepts. */

const SUPERSCRIPTS: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  '⁻': '-', '⁺': '+', 'ⁿ': 'n', 'ˣ': 'x', '⁽': '(', '⁾': ')',
}

/** √9 → sqrt(9), √(1+x) → sqrt(1+x), √x → sqrt(x) */
function expandRoots(s: string): string {
  for (const [glyph, fn] of [['√', 'sqrt'], ['∛', 'cbrt']] as const) {
    let guard = 0
    while (s.includes(glyph) && guard++ < 100) {
      const at = s.lastIndexOf(glyph)
      const before = s.slice(0, at)
      const rest = s.slice(at + 1).trimStart()
      if (rest.startsWith('(')) {
        s = `${before}${fn}${rest}`
        continue
      }
      const m = rest.match(/^(\d+(?:\.\d+)?|[a-zA-Z_]\w*(?:\([^()]*\))?)/)
      if (!m) throw new Error('A root sign needs a number or bracket after it.')
      s = `${before}${fn}(${m[0]})${rest.slice(m[0].length)}`
    }
  }
  return s
}

export function normalize(input: string): string {
  let s = input.trim()
  s = s.replace(/[\u200b\u2060\ufeff]/g, '').replace(/[\u00a0\u202f\u2009]/g, ' ')
  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺ⁿˣ⁽⁾]+/g, (run) => {
    const body = [...run].map((c) => SUPERSCRIPTS[c]).join('')
    return /^\w$/.test(body) ? `^${body}` : `^(${body})`
  })
  s = s
    .replace(/[×✕✖·⋅∙]/g, '*')
    .replace(/[÷∕⁄]/g, '/')
    .replace(/[−–—]/g, '-')
    .replace(/\*\*/g, '^')
    .replace(/π/g, ' pi ')
    .replace(/[φϕ]/g, ' phi ')
    .replace(/τ/g, ' tau ')
    .replace(/∞/g, ' Infinity ')
    .replace(/½/g, '(1/2)').replace(/¼/g, '(1/4)').replace(/¾/g, '(3/4)').replace(/⅓/g, '(1/3)').replace(/⅔/g, '(2/3)')
    .replace(/[₹$€£¥]/g, '')
    .replace(/°/g, ' deg ')
  // Thousands separators, Western (1,234,567) and Indian (12,34,567), but never function arguments:
  // the groups must be complete, and inside a call such as max(1,234) commas stay commas.
  s = stripGrouping(s)
  s = expandRoots(s)
  // A % with an operand straight after it is a remainder; anywhere else it is a percentage.
  // The parser's postfix ' carries the percentage, so it binds as tightly as a factorial.
  s = s.replace(/%\s*(?=[\w(.])(?!of\b)/g, ' mod ').replace(/%/g, "'").replace(/'\s*of\b/gi, "' *")
  s = s.replace(/\bln\s*\(/gi, 'ln(').replace(/\blog10\s*\(/gi, 'log(').replace(/\barc(sin|cos|tan)/gi, 'a$1')
  s = s.replace(/\b(a?sin|a?cos|a?tan|sinh|cosh|tanh|ln|log|sqrt)\s+(\d+(?:\.\d+)?|pi|[a-z])(?![\w(])/gi, (_, f, a) => `${f.toLowerCase()}(${a})`)
  s = s.replace(/(\d+|\b[a-z]\b)\s*(nCr|nPr)\s*(\d+|\b[a-z]\b)/g, '$2($1,$3)')
  s = s.replace(/\bPI\b|\bPi\b/g, 'pi')
  return s.replace(/\s+/g, ' ').trim()
}

function stripGrouping(s: string): string {
  let out = ''
  let i = 0
  const stack: boolean[] = [] // true when the open bracket belongs to a call or matrix
  while (i < s.length) {
    const c = s[i]
    if (c === '(' || c === '[') {
      stack.push(c === '[' || /[a-zA-Z_]\w*\s*$/.test(s.slice(0, i)))
      out += c
      i++
      continue
    }
    if (c === ')' || c === ']') {
      stack.pop()
      out += c
      i++
      continue
    }
    if (/\d/.test(c) && !/[\w.]/.test(s[i - 1] ?? '')) {
      const m = s.slice(i).match(/^\d{1,3}(?:,\d{2,3})*,\d{3}(?!\d)(?!,\d)/)
      if (m && !stack.some(Boolean)) {
        out += m[0].replace(/,/g, '')
        i += m[0].length
        continue
      }
      const n = s.slice(i).match(/^\d+/)!
      out += n[0]
      i += n[0].length
      continue
    }
    out += c
    i++
  }
  return out
}

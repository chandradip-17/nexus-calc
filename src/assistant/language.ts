/** Everyday English → numbers, amounts and expressions. */
const UNITS: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 }
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }
const SCALES: Record<string, number> = { hundred: 100, thousand: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, million: 1e6, crore: 1e7, crores: 1e7, billion: 1e9, trillion: 1e12 }

/** "two hundred and five" → 205, "2.5 lakh" → 250000, "10k" → 10000 */
export function wordsToNumbers(text: string): string {
  let s = text.replace(/(\d)\s*,\s*(?=\d{2,3}(?:\D|$))/g, '$1,')
  s = s.replace(/(\d)k\b/gi, '$1 thousand').replace(/\b(\d[\d,]*(?:\.\d+)?)\s*(cr|mn|bn)\b/gi, (_, n, u) => `${n} ${{ cr: 'crore', mn: 'million', bn: 'billion' }[u.toLowerCase() as 'cr']}`)
  const toks = s.split(/(\s+|-(?=[a-z])|(?<=[a-z\d])(?=[?!,;:)])|(?<=\()|\.(?=\s|$))/i)
  const out: string[] = []
  let i = 0
  const word = (k: number) => toks[k]?.toLowerCase()
  const isNum = (w?: string) => w !== undefined && (w in UNITS || w in TENS)
  const digits = (w?: string) => (w && /^[₹$€£]?\d[\d,]*(\.\d+)?$/.test(w) ? Number(w.replace(/[₹$€£,]/g, '')) : null)
  while (i < toks.length) {
    const w = word(i)
    const d = digits(w)
    const nextWord = (k: number) => { let j = k + 1; while (j < toks.length && /^(\s+|-)?$/.test(toks[j] ?? '')) j++; return j }
    if (isNum(w) || (d !== null && word(nextWord(i))! in SCALES)) {
      let total = 0
      let cur = d ?? 0
      let j = i
      let end = i
      if (d !== null) { j = nextWord(i) }
      for (; j < toks.length; j = nextWord(j)) {
        const t = word(j)
        if (t === 'and' && isNum(word(nextWord(j))) && (total > 0 || cur >= 100)) continue
        if (t === 'point' && end > i - 1) {
          let frac = ''
          let k = nextWord(j)
          while (word(k)! in UNITS && UNITS[word(k)!] < 10) { frac += UNITS[word(k)!]; end = k; k = nextWord(k) }
          if (frac) { cur = Number(`${cur}.${frac}`); j = end; continue }
          break
        }
        if (t in UNITS) { if (cur % 10 !== 0 && cur % 100 !== 0) break; if (cur > 0 && end !== i && cur % 100 === 0 && cur < 100) break; cur += UNITS[t] }
        else if (t in TENS) { if (cur % 100 !== 0) break; cur += TENS[t] }
        else if (t === 'hundred') cur = (cur || 1) * 100
        else if (t in SCALES) { total += (cur || 1) * SCALES[t]; cur = 0 }
        else break
        end = j
      }
      out.push(String(Number((total + cur).toPrecision(15))))
      i = end + 1
      continue
    }
    out.push(toks[i] ?? '')
    i++
  }
  return out.join('')
}

const REPLACE: [RegExp, string][] = [
  [/\b(the\s+)?square root of\b/gi, ' sqrt '], [/\b(the\s+)?cube root of\b/gi, ' cbrt '], [/\broot of\b/gi, ' sqrt '],
  [/\bto the power(?: of)?\b|\braised to(?: the power(?: of)?)?\b/gi, '^'], [/\bsquared\b/gi, '^2'], [/\bcubed\b/gi, '^3'],
  [/\b(the\s+)?square of\s+(\d+(?:\.\d+)?)/gi, '($2)^2'], [/\b(the\s+)?cube of\s+(\d+(?:\.\d+)?)/gi, '($2)^3'],
  [/\bplus\b|\badded to\b/gi, '+'], [/\bminus\b|\bless\b/gi, '-'], [/\b(times|multiplied by|into)\b/gi, '*'], [/\b(divided by|over)\b/gi, '/'],
  [/(\d)\s*x\s*(?=\d)/gi, '$1 * '],
  [/\bfactorial of\s+(\d+)/gi, '($1)!'], [/(\d+)\s+factorial\b/gi, '($1)!'],
  [/\b(\d+)\s+choose\s+(\d+)/gi, 'nCr($1,$2)'], [/\b(\d+)\s*(?:c|ncr)\s*(\d+)\b/gi, 'nCr($1,$2)'], [/\b(\d+)\s*(?:p|npr)\s*(\d+)\b/gi, 'nPr($1,$2)'],
  [/\bsine(?: of)?\b/gi, 'sin'], [/\bcosine(?: of)?\b/gi, 'cos'], [/\btangent(?: of)?\b/gi, 'tan'], [/\b(sin|cos|tan|log|ln)\s+of\b/gi, '$1'],
  [/\bnatural log(?:arithm)?(?: of)?\b/gi, 'ln'], [/\blog(?:arithm)?(?: of)?\s+(\d+(?:\.\d+)?)\s+(?:to )?base\s+(\d+)/gi, 'log($1,$2)'], [/\blogarithm(?: of)?\b/gi, 'log'],
  [/\bdegrees?\b/gi, '°'], [/\bradians?\b/gi, ''], [/\bper\s*cent\b|\bpercent\b/gi, '%'], [/\bmodulo\b/gi, ' mod '],
  [/\bopen (?:bracket|parenthesis)\b/gi, '('], [/\bclose (?:bracket|parenthesis)\b/gi, ')'], [/\bpoint\b/gi, '.'], [/\bequals?(?: to)?\b/gi, '='],
  [/\b(half) of\b/gi, '(1/2) *'], [/\b(a )?quarter of\b/gi, '(1/4) *'], [/\b(a )?third of\b/gi, '(1/3) *'], [/\bdouble\b/gi, '2 *'], [/\btriple\b/gi, '3 *'],
]
export function toMath(text: string): string {
  let s = wordsToNumbers(text)
  for (const [re, to] of REPLACE) s = s.replace(re, to)
  s = s.replace(/\b(sqrt|cbrt|sin|cos|tan|ln|log)\s+(?!\()(\d+(?:\.\d+)?|[a-z]|pi)\s*(°)?/gi, (_, f, a, d) => `${f}(${a}${d ?? ''})`)
  return s.replace(/\s+/g, ' ').trim()
}

/** Removes conversational wrapping so only the maths is left. */
export const strip = (t: string): string => t
  .replace(/^(?:\s*(?:hey|hi|hello|ok(?:ay)?|please|pls|kindly|nexus|can you|could you|would you|will you|i want to|i need to|help me(?: to)?|let'?s|so|now|and|then)\b[\s,]*)+/i, '')
  .replace(/^(?:calculate|compute|evaluate|work out|find|solve|what(?:'s| is| are)|how much is|give me|tell me|show me|simplify|explain)\s+(?:me\s+)?(?:the\s+(?:value|result|answer)\s+(?:of|to)\s+)?/i, '')
  .replace(/\s*(?:please|for me|thanks|thank you)\s*[?.!]*$/i, '').replace(/[?.!\s]+$/, '').trim()

export interface Amounts { percents: number[]; years: number | null; money: number[] }
export function amounts(text: string): Amounts {
  let s = wordsToNumbers(text).replace(/(\d),(?=\d{2,3}\b)/g, '$1')
  const percents: number[] = []
  s = s.replace(/(\d+(?:\.\d+)?)\s*(?:%|per\s*cent|percent)/gi, (_, n) => { percents.push(Number(n)); return ' ' })
  let years: number | null = null
  s = s.replace(/(\d+(?:\.\d+)?)\s*-?\s*(years?|yrs?|yr|months?|mos?)\b/gi, (_, n, u) => { years = (years ?? 0) + Number(n) / (/^y/i.test(u) ? 1 : 12); return ' ' })
  const money = [...s.matchAll(/(?<![\w.])\d+(?:\.\d+)?(?![\w%])/g)].map((m) => Number(m[0]))
  return { percents, years, money }
}

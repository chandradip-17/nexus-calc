/** Financial tools. Each result is confirmed by a second method: a month-by-month simulation or the inverse formula. */
import { CalcError } from './core.ts'
import type { Verification } from './core.ts'
import type { Step } from './types.ts'

export type FieldKind = 'money' | 'percent' | 'years' | 'number' | 'choice'
export interface Field { id: string; label: string; kind: FieldKind; initial: number; min?: number; max?: number; step?: number; slider?: [number, number]; hint?: string; options?: [number, string][] }
export type Values = Record<string, number>
export interface Series { name: string; values: number[] }
export interface FinanceResult {
  headline: { label: string; value: number; kind: 'money' | 'percent' }
  rows: { label: string; value: number; kind: 'money' | 'percent' | 'number' | 'years' }[]
  steps: Step[]
  chart?: { x: string[]; xLabel: string; series: Series[]; stacked: boolean }
  verification: Verification
  table?: { columns: string[]; rows: (string | number)[][] }
}
export interface Slab { upTo: number | null; rate: number }
export interface Tool { id: string; name: string; blurb: string; formula: string; fields: Field[]; compute: (v: Values, extra?: { slabs?: Slab[] }) => FinanceResult }

const n2 = (x: number) => String(Number(x.toPrecision(10)))
const near = (a: number, b: number, tol = 1e-8) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b))
const verify = (ok: boolean, summary: string, label: string, value: string): Verification => ({ status: ok ? 'verified' : 'unverified', summary: ok ? summary : 'A second method gave a different result. Treat this with caution.', checks: [{ label, value, ok }] })
const need = (ok: boolean, message: string) => { if (!ok) throw new CalcError(message) }
const money = (id: string, label: string, initial: number, slider: [number, number], hint?: string): Field => ({ id, label, kind: 'money', initial, min: 0, max: 1e13, slider, hint })
const pct = (id: string, label: string, initial: number, max = 30, hint?: string): Field => ({ id, label, kind: 'percent', initial, min: 0, max: 1000, step: 0.1, slider: [0, max], hint })
const years = (id = 'years', label = 'Time', initial = 5, max = 40): Field => ({ id, label, kind: 'years', initial, min: 0.08, max: 100, step: 1, slider: [1, max] })
const round2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100

/** Year marks for a chart, always including the final (possibly fractional) year. */
const marks = (y: number) => { const w = Math.floor(y + 1e-9); const out = Array.from({ length: w + 1 }, (_, i) => i); if (y - w > 1e-9) out.push(y); return out }

/** Monthly payment that clears a loan. */
export const payment = (p: number, annual: number, months: number) => { const r = annual / 1200; return r === 0 ? p / months : (p * r) / -Math.expm1(-months * Math.log1p(r)) }

function loan(p: number, annual: number, y: number, extra = 0) {
  const months = Math.round(y * 12)
  need(p > 0, 'Enter a loan amount above zero.')
  need(months >= 1, 'The loan needs to last at least one month.')
  const emi = payment(p, annual, months)
  const r = annual / 1200
  let bal = p
  let interest = 0
  let used = 0
  const yearly: { interest: number; principal: number; balance: number }[] = []
  let [yi, yp] = [0, 0]
  for (let m = 1; m <= months && bal > 1e-9 * p; m++) {
    const i = bal * r
    const pay = Math.min(bal + i, emi + extra)
    bal = bal + i - pay
    interest += i; yi += i; yp += pay - i; used = m
    if (m % 12 === 0 || m === months || bal <= 1e-9 * p) { yearly.push({ interest: yi, principal: yp, balance: Math.max(0, bal) }); yi = 0; yp = 0 }
  }
  return { emi, months, interest, bal, used, yearly }
}

export const TOOLS: Tool[] = [
  {
    id: 'compound', name: 'Compound interest', blurb: 'Interest that earns interest.', formula: 'A = P\\left(1 + \\frac{r}{n}\\right)^{nt}',
    fields: [money('p', 'Starting amount', 50000, [1000, 1000000]), pct('r', 'Interest rate per year', 8), years('t', 'Time', 5),
      { id: 'n', label: 'Compounded', kind: 'choice', initial: 1, options: [[1, 'Yearly'], [2, 'Half-yearly'], [4, 'Quarterly'], [12, 'Monthly'], [365, 'Daily']] }],
    compute: ({ p, r, t, n }) => {
      need(p > 0, 'Enter a starting amount above zero.')
      const i = r / 100 / n
      const A = p * Math.exp(n * t * Math.log1p(i))
      const whole = Math.floor(n * t + 1e-9)
      let sim = p
      for (let k = 0; k < whole; k++) sim += sim * i
      sim *= Math.exp((n * t - whole) * Math.log1p(i))
      const xs = marks(t)
      return {
        headline: { label: 'Final amount', value: A, kind: 'money' },
        rows: [{ label: 'Interest earned', value: A - p, kind: 'money' }, { label: 'Same rate with simple interest', value: p * (1 + (r * t) / 100), kind: 'money' }, { label: 'Effective yearly rate', value: Math.expm1(n * Math.log1p(i)) * 100, kind: 'percent' }],
        steps: [{ title: 'Put the numbers into the formula', latex: `A = ${n2(p)}\\left(1 + \\frac{${n2(r / 100)}}{${n}}\\right)^{${n} \\times ${n2(t)}}` }, { title: 'Work out growth per period', detail: `Each period multiplies the balance by ${n2(1 + i)}.`, latex: `1 + \\frac{${n2(r / 100)}}{${n}} = ${n2(1 + i)}` }, { title: 'Apply it for every period', latex: `A = ${n2(p)} \\times ${n2(A / p)} = ${round2(A).toFixed(2)}` }, { title: 'Subtract what you put in', latex: `A - P = ${round2(A - p).toFixed(2)}` }],
        chart: { x: xs.map((y) => String(Number(y.toFixed(1)))), xLabel: 'Year', stacked: true, series: [{ name: 'Starting amount', values: xs.map(() => p) }, { name: 'Interest', values: xs.map((y) => p * Math.exp(n * y * Math.log1p(i)) - p) }] },
        verification: verify(near(A, sim), 'Growing the balance one period at a time gives the same total.', 'Period-by-period simulation', round2(sim).toFixed(2)),
      }
    },
  },
  {
    id: 'simple', name: 'Simple interest', blurb: 'Interest on the original amount only.', formula: 'I = \\frac{P \\times R \\times T}{100}',
    fields: [money('p', 'Amount', 50000, [1000, 1000000]), pct('r', 'Interest rate per year', 8), years('t', 'Time', 5)],
    compute: ({ p, r, t }) => {
      need(p > 0, 'Enter an amount above zero.')
      const I = (p * r * t) / 100
      const xs = marks(t)
      return {
        headline: { label: 'Interest', value: I, kind: 'money' }, rows: [{ label: 'Total to pay or receive', value: p + I, kind: 'money' }, { label: 'Interest per year', value: (p * r) / 100, kind: 'money' }],
        steps: [{ title: 'Put the numbers into the formula', latex: `I = \\frac{${n2(p)} \\times ${n2(r)} \\times ${n2(t)}}{100} = ${round2(I).toFixed(2)}` }, { title: 'Add the original amount', latex: `${n2(p)} + ${round2(I).toFixed(2)} = ${round2(p + I).toFixed(2)}` }],
        chart: { x: xs.map((y) => String(Number(y.toFixed(1)))), xLabel: 'Year', stacked: true, series: [{ name: 'Amount', values: xs.map(() => p) }, { name: 'Interest', values: xs.map((y) => (p * r * y) / 100) }] },
        verification: verify(near(r === 0 || t === 0 ? p : I / ((r / 100) * t), p), 'Working backwards from the interest gives the original amount.', 'Recovered amount', n2(r === 0 || t === 0 ? p : I / ((r / 100) * t))),
      }
    },
  },
  {
    id: 'emi', name: 'Loan EMI', blurb: 'The fixed monthly payment on a loan.', formula: '\\text{EMI} = \\frac{P\\,r\\,(1+r)^{n}}{(1+r)^{n}-1}',
    fields: [money('p', 'Loan amount', 1000000, [50000, 10000000]), pct('r', 'Interest rate per year', 9), years('t', 'Loan length', 10, 30), money('x', 'Extra payment each month', 0, [0, 50000], 'Optional. Shows how much sooner the loan ends.')],
    compute: ({ p, r, t, x }) => {
      const L = loan(p, r, t)
      const E = x > 0 ? loan(p, r, t, x) : L
      const i = r / 1200
      return {
        headline: { label: 'Monthly payment', value: L.emi, kind: 'money' },
        rows: [{ label: 'Total interest', value: E.interest, kind: 'money' }, { label: 'Total paid', value: p + E.interest, kind: 'money' }, ...(x > 0 ? [{ label: 'Interest saved by paying extra', value: L.interest - E.interest, kind: 'money' as const }, { label: 'Months saved', value: L.used - E.used, kind: 'number' as const }] : [{ label: 'Interest as a share of the loan', value: (L.interest / p) * 100, kind: 'percent' as const }])],
        steps: [{ title: 'Convert to a monthly rate', latex: `r = \\frac{${n2(r)}}{12 \\times 100} = ${n2(i)}` }, { title: 'Count the payments', latex: `n = ${n2(t)} \\times 12 = ${L.months}` }, { title: 'Put them into the formula', latex: r === 0 ? `\\text{EMI} = \\frac{${n2(p)}}{${L.months}} = ${round2(L.emi).toFixed(2)}` : `\\text{EMI} = \\frac{${n2(p)} \\times ${n2(i)} \\times ${n2((1 + i) ** L.months)}}{${n2((1 + i) ** L.months)} - 1} = ${round2(L.emi).toFixed(2)}` }, { title: 'Find the total interest', latex: `${round2(L.emi).toFixed(2)} \\times ${L.months} - ${n2(p)} = ${round2(L.interest).toFixed(2)}` }],
        chart: { x: E.yearly.map((_, k) => String(k + 1)), xLabel: 'Year', stacked: true, series: [{ name: 'Principal paid', values: E.yearly.map((q) => q.principal) }, { name: 'Interest paid', values: E.yearly.map((q) => q.interest) }] },
        table: { columns: ['Year', 'Principal', 'Interest', 'Balance left'], rows: E.yearly.map((q, k) => [String(k + 1), q.principal, q.interest, q.balance]) },
        verification: verify(Math.abs(L.bal) < 1e-6 * p, `Paying this amount for ${L.months} months leaves a balance of exactly zero.`, 'Balance after the last payment', Math.abs(round2(L.bal)).toFixed(2)),
      }
    },
  },
  {
    id: 'mortgage', name: 'Mortgage', blurb: 'A home loan with deposit, tax and insurance.', formula: 'M = \\frac{(H - D)\\,r\\,(1+r)^{n}}{(1+r)^{n}-1} + \\frac{\\text{tax} + \\text{insurance}}{12}',
    fields: [money('h', 'Home price', 6000000, [500000, 50000000]), pct('d', 'Deposit', 20, 90, 'Share of the price paid upfront.'), pct('r', 'Interest rate per year', 8.5, 20), years('t', 'Loan length', 20, 30), money('tax', 'Property tax per year', 12000, [0, 200000]), money('ins', 'Home insurance per year', 6000, [0, 100000])],
    compute: ({ h, d, r, t, tax, ins }) => {
      need(d < 100, 'The deposit must be below 100%.')
      const p = h * (1 - d / 100)
      const L = loan(p, r, t)
      const all = L.emi + (tax + ins) / 12
      return {
        headline: { label: 'Monthly cost', value: all, kind: 'money' },
        rows: [{ label: 'Loan payment', value: L.emi, kind: 'money' }, { label: 'Tax and insurance per month', value: (tax + ins) / 12, kind: 'money' }, { label: 'Deposit', value: h - p, kind: 'money' }, { label: 'Amount borrowed', value: p, kind: 'money' }, { label: 'Total interest', value: L.interest, kind: 'money' }],
        steps: [{ title: 'Take off the deposit', latex: `${n2(h)} \\times (1 - ${n2(d / 100)}) = ${n2(p)}` }, { title: 'Find the monthly loan payment', detail: `The EMI formula with ${L.months} payments at ${n2(r / 12)}% a month.`, latex: `${round2(L.emi).toFixed(2)}` }, { title: 'Add tax and insurance', latex: `${round2(L.emi).toFixed(2)} + \\frac{${n2(tax)} + ${n2(ins)}}{12} = ${round2(all).toFixed(2)}` }],
        chart: { x: L.yearly.map((_, k) => String(k + 1)), xLabel: 'Year', stacked: true, series: [{ name: 'Principal paid', values: L.yearly.map((q) => q.principal) }, { name: 'Interest paid', values: L.yearly.map((q) => q.interest) }] },
        table: { columns: ['Year', 'Principal', 'Interest', 'Balance left'], rows: L.yearly.map((q, k) => [String(k + 1), q.principal, q.interest, q.balance]) },
        verification: verify(Math.abs(L.bal) < 1e-6 * p, `Paying this for ${L.months} months clears the loan exactly.`, 'Balance after the last payment', Math.abs(round2(L.bal)).toFixed(2)),
      }
    },
  },
  {
    id: 'sip', name: 'SIP', blurb: 'Investing a fixed amount every month.', formula: 'FV = P \\times \\frac{(1+i)^{n} - 1}{i} \\times (1+i)',
    fields: [money('p', 'Invested each month', 10000, [500, 200000]), pct('r', 'Expected return per year', 12, 30, 'An assumption, not a promise. Markets go down as well as up.'), years('t', 'Time', 15), pct('g', 'Raise the amount each year by', 0, 25)],
    compute: ({ p, r, t, g }) => {
      need(p > 0, 'Enter a monthly amount above zero.')
      const months = Math.round(t * 12)
      need(months >= 1, 'Invest for at least one month.')
      const i = r / 1200
      let bal = 0
      let put = 0
      let amt = p
      const xs: string[] = []
      const [inv, gain]: [number[], number[]] = [[], []]
      for (let m = 1; m <= months; m++) {
        if (m > 1 && (m - 1) % 12 === 0) amt *= 1 + g / 100
        bal = (bal + amt) * (1 + i); put += amt
        if (m % 12 === 0 || m === months) { xs.push(String(Number((m / 12).toFixed(1)))); inv.push(put); gain.push(bal - put) }
      }
      // Closed form, one geometric series per year of equal payments
      let closed = 0
      for (let y = 0; y * 12 < months; y++) { const k = Math.min(12, months - y * 12); const a = p * (1 + g / 100) ** y; const left = months - y * 12 - k; closed += i === 0 ? a * k : a * ((Math.expm1(k * Math.log1p(i)) / i) * (1 + i)) * (1 + i) ** left }
      return {
        headline: { label: 'Projected value', value: closed, kind: 'money' }, rows: [{ label: 'Total invested', value: put, kind: 'money' }, { label: 'Projected gain', value: closed - put, kind: 'money' }, { label: 'Value per 1 invested', value: closed / put, kind: 'number' }],
        steps: [{ title: 'Convert to a monthly return', latex: `i = \\frac{${n2(r)}}{12 \\times 100} = ${n2(i)}` }, { title: 'Count the payments', latex: `n = ${months}` }, g === 0 && i > 0 ? { title: 'Put them into the formula', latex: `FV = ${n2(p)} \\times \\frac{${n2((1 + i) ** months)} - 1}{${n2(i)}} \\times ${n2(1 + i)} = ${round2(closed).toFixed(2)}` } : { title: 'Add up each year’s payments', detail: `Payments grow by ${n2(g)}% a year, so each year is its own series.`, latex: `FV = ${round2(closed).toFixed(2)}` }],
        chart: { x: xs, xLabel: 'Year', stacked: true, series: [{ name: 'Invested', values: inv }, { name: 'Projected gain', values: gain }] },
        verification: verify(near(closed, bal, 1e-7), 'Simulating every monthly payment gives the same total as the formula.', 'Month-by-month simulation', round2(bal).toFixed(2)),
      }
    },
  },
  {
    id: 'growth', name: 'Investment growth', blurb: 'A lump sum plus regular savings, with inflation.', formula: 'FV = P(1+i)^{n} + C\\,\\frac{(1+i)^{n}-1}{i}',
    fields: [money('p', 'Starting amount', 200000, [0, 5000000]), money('c', 'Added each month', 5000, [0, 200000]), pct('r', 'Expected return per year', 10), years('t', 'Time', 15), pct('f', 'Inflation per year', 5, 15, 'Used to show the result in today’s money.')],
    compute: ({ p, c, r, t, f }) => {
      need(p + c > 0, 'Enter a starting amount or a monthly amount.')
      const n = Math.round(t * 12)
      need(n >= 1, 'Invest for at least one month.')
      const i = r / 1200
      const at = (m: number) => p * (1 + i) ** m + (i === 0 ? c * m : c * (Math.expm1(m * Math.log1p(i)) / i))
      const FV = at(n)
      let sim = p
      for (let m = 0; m < n; m++) sim = sim * (1 + i) + c
      const real = FV / (1 + f / 100) ** (n / 12)
      const xs = marks(n / 12)
      const put = (y: number) => p + c * Math.round(y * 12)
      return {
        headline: { label: 'Projected value', value: FV, kind: 'money' }, rows: [{ label: 'In today’s money', value: real, kind: 'money' }, { label: 'Total put in', value: put(n / 12), kind: 'money' }, { label: 'Projected gain', value: FV - put(n / 12), kind: 'money' }],
        steps: [{ title: 'Grow the starting amount', latex: `${n2(p)} \\times (1 + ${n2(i)})^{${n}} = ${round2(p * (1 + i) ** n).toFixed(2)}` }, { title: 'Grow the monthly savings', latex: `${round2(FV - p * (1 + i) ** n).toFixed(2)}` }, { title: 'Add them', latex: `FV = ${round2(FV).toFixed(2)}` }, { title: 'Remove inflation', latex: `\\frac{${round2(FV).toFixed(2)}}{(1 + ${n2(f / 100)})^{${n2(n / 12)}}} = ${round2(real).toFixed(2)}` }],
        chart: { x: xs.map((y) => String(Number(y.toFixed(1)))), xLabel: 'Year', stacked: true, series: [{ name: 'Put in', values: xs.map(put) }, { name: 'Projected gain', values: xs.map((y) => Math.max(0, at(Math.round(y * 12)) - put(y))) }] },
        verification: verify(near(FV, sim, 1e-7), 'Simulating month by month gives the same total.', 'Month-by-month simulation', round2(sim).toFixed(2)),
      }
    },
  },
  {
    id: 'roi', name: 'ROI', blurb: 'How well an investment did, per year.', formula: '\\text{ROI} = \\frac{V - C}{C} \\times 100',
    fields: [money('c', 'Amount invested', 100000, [1000, 5000000]), money('v', 'Value now', 150000, [0, 10000000]), years('t', 'Time held', 3)],
    compute: ({ c, v, t }) => {
      need(c > 0, 'Enter the amount invested.')
      const roi = ((v - c) / c) * 100
      const cagr = v > 0 ? ((v / c) ** (1 / t) - 1) * 100 : -100
      const back = c * (1 + cagr / 100) ** t
      return {
        headline: { label: 'Total return', value: roi, kind: 'percent' }, rows: [{ label: v >= c ? 'Gain' : 'Loss', value: Math.abs(v - c), kind: 'money' }, { label: 'Yearly growth (CAGR)', value: cagr, kind: 'percent' }],
        steps: [{ title: 'Find the change', latex: `${n2(v)} - ${n2(c)} = ${n2(v - c)}` }, { title: 'Compare it with what was invested', latex: `\\frac{${n2(v - c)}}{${n2(c)}} \\times 100 = ${n2(round2(roi))}\\%` }, { title: 'Spread it over the years', latex: `\\left(\\frac{${n2(v)}}{${n2(c)}}\\right)^{1/${n2(t)}} - 1 = ${n2(round2(cagr))}\\%` }],
        verification: verify(near(back, v, 1e-7), 'Growing the investment at this yearly rate lands on the current value.', 'Recovered value', round2(back).toFixed(2)),
      }
    },
  },
  {
    id: 'profit', name: 'Profit and loss', blurb: 'Margin and markup on what you sell.', formula: '\\text{margin} = \\frac{S - C}{S},\\quad \\text{markup} = \\frac{S - C}{C}',
    fields: [money('c', 'Cost per item', 400, [1, 10000]), money('s', 'Selling price per item', 550, [1, 15000]), { id: 'q', label: 'Items sold', kind: 'number', initial: 100, min: 0, max: 1e9, step: 1, slider: [1, 5000] }, money('f', 'Fixed costs', 5000, [0, 500000], 'Rent, tools, fees and so on.')],
    compute: ({ c, s, q, f }) => {
      need(c > 0 && s > 0, 'Enter a cost and a selling price above zero.')
      const P = (s - c) * q - f
      return {
        headline: { label: P >= 0 ? 'Profit' : 'Loss', value: Math.abs(P), kind: 'money' },
        rows: [{ label: 'Margin per item', value: ((s - c) / s) * 100, kind: 'percent' }, { label: 'Markup per item', value: ((s - c) / c) * 100, kind: 'percent' }, { label: 'Revenue', value: s * q, kind: 'money' }, ...(s > c && f > 0 ? [{ label: 'Items needed to break even', value: Math.ceil(f / (s - c)), kind: 'number' as const }] : [])],
        steps: [{ title: 'Find the profit on one item', latex: `${n2(s)} - ${n2(c)} = ${n2(s - c)}` }, { title: 'Multiply by the number sold', latex: `${n2(s - c)} \\times ${n2(q)} = ${n2((s - c) * q)}` }, { title: 'Take off fixed costs', latex: `${n2((s - c) * q)} - ${n2(f)} = ${n2(P)}` }],
        verification: verify(near(s * q - (c * q + f), P), 'Total revenue minus total cost gives the same figure.', 'Revenue minus all costs', n2(round2(s * q - (c * q + f)))),
      }
    },
  },
  {
    id: 'discount', name: 'Discount', blurb: 'What you pay after discounts and tax.', formula: 'F = P\\left(1 - \\frac{d_1}{100}\\right)\\left(1 - \\frac{d_2}{100}\\right)\\left(1 + \\frac{t}{100}\\right)',
    fields: [money('p', 'Marked price', 2499, [100, 100000]), pct('d', 'Discount', 25, 90), pct('e', 'Extra discount', 0, 50, 'Applied to the already reduced price.'), pct('x', 'Tax added', 0, 28)],
    compute: ({ p, d, e, x }) => {
      need(d <= 100 && e <= 100, 'A discount cannot be above 100%.')
      const sub1 = p * (1 - d / 100)
      const sub2 = sub1 * (1 - e / 100)
      const F = sub2 * (1 + x / 100)
      const eff = 100 - (100 - d) * (100 - e) / 100
      const alt = p * (1 - eff / 100) * (1 + x / 100)
      return {
        headline: { label: 'You pay', value: F, kind: 'money' }, rows: [{ label: 'You save', value: p - sub2, kind: 'money' }, { label: 'Combined discount', value: eff, kind: 'percent' }, ...(x > 0 ? [{ label: 'Tax', value: F - sub2, kind: 'money' as const }] : [])],
        steps: [{ title: 'Apply the discount', latex: `${n2(p)} \\times ${n2(1 - d / 100)} = ${n2(sub1)}` }, ...(e > 0 ? [{ title: 'Apply the extra discount', detail: `${n2(d)}% and then ${n2(e)}% is ${n2(eff)}%, not ${n2(d + e)}%.`, latex: `${n2(sub1)} \\times ${n2(1 - e / 100)} = ${n2(sub2)}` }] : []), ...(x > 0 ? [{ title: 'Add tax', latex: `${n2(sub2)} \\times ${n2(1 + x / 100)} = ${n2(F)}` }] : [])],
        verification: verify(near(alt, F), 'Using the single combined discount gives the same price.', 'Combined-discount route', round2(alt).toFixed(2)),
      }
    },
  },
  {
    id: 'tax', name: 'Income tax', blurb: 'Slab-based tax with rates you control.', formula: '\\text{tax} = \\sum (\\text{income in slab} \\times \\text{slab rate})',
    fields: [money('i', 'Yearly income', 1500000, [100000, 10000000]), money('d', 'Deductions', 75000, [0, 500000]), money('z', 'No tax up to', 1200000, [0, 2000000], 'Taxable income at or below this pays nothing. Set to 0 to switch off.'), pct('c', 'Surcharge or cess on tax', 4, 20)],
    compute: ({ i, d, z, c }, extra) => {
      const slabs = extra?.slabs ?? DEFAULT_SLABS
      need(slabs.length > 0, 'Add at least one tax slab.')
      let last = 0
      slabs.forEach((s, k) => { if (s.upTo === null) need(k === slabs.length - 1, 'Only the last slab can be open-ended.'); else { need(s.upTo > last, `Slab ${k + 1} must end above the one before it.`); last = s.upTo } need(s.rate >= 0 && s.rate <= 100, 'Slab rates must be between 0% and 100%.') })
      const base = Math.max(0, i - d)
      const rows: { from: number; to: number | null; rate: number; amount: number; tax: number }[] = []
      let from = 0
      for (const s of slabs) { const amount = Math.max(0, Math.min(base, s.upTo ?? Infinity) - from); rows.push({ from, to: s.upTo, rate: s.rate, amount, tax: (amount * s.rate) / 100 }); from = s.upTo ?? from }
      let tax = rows.reduce((q, r) => q + r.tax, 0)
      const before = tax
      const rebate = z > 0 && base <= z
      // Just above the threshold, tax is capped at the income over it, so earning more never leaves you worse off.
      const relief = z > 0 && base > z && tax > base - z
      if (rebate) tax = 0
      else if (relief) tax = base - z
      const total = tax * (1 + c / 100)
      let alt = 0
      let prev = 0
      from = 0
      for (const s of slabs) { alt += Math.max(0, base - from) * ((s.rate - prev) / 100); prev = s.rate; from = s.upTo ?? from }
      const covered = slabs[slabs.length - 1].upTo
      if (covered !== null && base > covered) alt -= (base - covered) * (prev / 100)
      return {
        headline: { label: 'Tax for the year', value: total, kind: 'money' }, rows: [{ label: 'Taxable income', value: base, kind: 'money' }, { label: 'Income after tax', value: i - total, kind: 'money' }, { label: 'Effective rate', value: i > 0 ? (total / i) * 100 : 0, kind: 'percent' }, { label: 'After tax per month', value: (i - total) / 12, kind: 'money' }],
        steps: [{ title: 'Take off deductions', latex: `${n2(i)} - ${n2(d)} = ${n2(base)}` }, { title: 'Tax each slab separately', latex: rows.filter((r) => r.tax > 0).map((r) => `${n2(r.amount)} \\times ${n2(r.rate)}\\% = ${n2(r.tax)}`).join(' \\\\ ') || '0' }, ...(rebate ? [{ title: 'Apply the no-tax threshold', detail: 'Taxable income is within the threshold, so no tax is due.', latex: `${n2(before)} \\to 0` }] : relief ? [{ title: 'Apply marginal relief', detail: 'Tax is capped at the income above the threshold.', latex: `${n2(before)} \\to ${n2(tax)}` }] : []), { title: 'Add the surcharge', latex: `${n2(tax)} \\times ${n2(1 + c / 100)} = ${n2(total)}` }],
        table: { columns: ['Slab', 'Rate', 'Income in slab', 'Tax'], rows: rows.map((r) => [r.to === null ? `Above ${r.from.toLocaleString('en-IN')}` : `${r.from.toLocaleString('en-IN')} to ${r.to.toLocaleString('en-IN')}`, `${r.rate}%`, r.amount, r.tax]) },
        verification: verify(near(alt, before), 'Adding up rate increases instead of slabs gives the same tax.', 'Rate-increase method, before relief', n2(round2(alt))),
      }
    },
  },
]
/** India, new regime, FY 2025-26. Shown as an editable example, never as advice. */
export const DEFAULT_SLABS: Slab[] = [{ upTo: 400000, rate: 0 }, { upTo: 800000, rate: 5 }, { upTo: 1200000, rate: 10 }, { upTo: 1600000, rate: 15 }, { upTo: 2000000, rate: 20 }, { upTo: 2400000, rate: 25 }, { upTo: null, rate: 30 }]
export const tool = (id: string): Tool => { const t = TOOLS.find((q) => q.id === id); if (!t) throw new CalcError('Unknown financial tool.'); return t }
export function runTool(id: string, values: Partial<Values>, extra?: { slabs?: Slab[] }): FinanceResult {
  const t = tool(id)
  const v: Values = {}
  for (const f of t.fields) {
    const raw = values[f.id] ?? f.initial
    need(Number.isFinite(raw), `${f.label} needs a number.`)
    need(f.min === undefined || raw >= f.min, `${f.label} is too small.`)
    need(f.max === undefined || raw <= f.max, `${f.label} is too large.`)
    v[f.id] = raw
  }
  const r = t.compute(v, extra)
  need(Number.isFinite(r.headline.value), 'These values produce a number too large to show.')
  return r
}

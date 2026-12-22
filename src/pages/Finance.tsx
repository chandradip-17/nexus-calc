import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Bookmark, ChartCandlestick, Coins, HandCoins, House, Landmark, Percent, PiggyBank, Plus, ReceiptText, Scale, Tag, Trash2, TrendingUp } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { CalcError, evaluate } from '../engine/core.ts'
import { DEFAULT_SLABS, runTool, TOOLS } from '../engine/finance.ts'
import type { Field as FieldDef, Slab, Tool } from '../engine/finance.ts'
import { DataTable } from '../components/charts.tsx'
import { FinanceView } from '../components/Results.tsx'
import { Steps } from '../components/Steps.tsx'
import { Tex } from '../components/Tex.tsx'
import { Button, Card, cx, ErrorNote, Field, IconButton, Input, PageHeader, Select } from '../components/ui.tsx'
import { CURRENCIES, useMoney } from '../lib/format.ts'
import { useTitle } from '../lib/hooks.ts'
import { toast, useHistory, useSettings, useWork } from '../lib/store.ts'

const ICONS: Record<string, LucideIcon> = { compound: TrendingUp, simple: Percent, emi: HandCoins, mortgage: House, sip: PiggyBank, growth: ChartCandlestick, roi: Coins, profit: Scale, discount: Tag, tax: Landmark }
/** Brings the chosen tool into view in the sideways list on small screens. */
const show = (el: HTMLElement | null) => { const list = el?.parentElement; if (el && list && list.scrollWidth > list.clientWidth) list.scrollLeft = el.offsetLeft - list.offsetLeft - 24 }
export default function Finance() {
  useTitle('Financial Tools')
  const [params, setParams] = useSearchParams()
  const { currency, set } = useSettings()
  const id = TOOLS.some((t) => t.id === params.get('tool')) ? params.get('tool')! : 'compound'
  const t = TOOLS.find((q) => q.id === id)!
  return (
    <>
      <PageHeader title="Financial Tools" actions={<label className="flex items-center gap-2 text-sm text-muted">Currency<Select value={currency} onChange={(e) => set({ currency: e.target.value })} className="w-28">{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select></label>}>Move a slider and the answer, chart and yearly table follow.</PageHeader>
      <div className="grid items-start gap-5 2xl:grid-cols-[13rem_minmax(0,1fr)]">
        <nav aria-label="Financial tools" className="flex gap-1 max-lg:overflow-x-auto max-lg:pb-2 lg:flex-wrap 2xl:grid">{TOOLS.map((q) => { const I = ICONS[q.id] ?? ReceiptText; return <button key={q.id} ref={q.id === id ? show : undefined} type="button" aria-current={q.id === id ? 'page' : undefined} onClick={() => setParams({ tool: q.id })} className={cx('flex min-h-10 shrink-0 items-center gap-2.5 rounded-[0.65rem] px-3 text-left font-medium whitespace-nowrap transition-colors', q.id === id ? 'bg-blue-soft text-text' : 'text-muted hover:bg-raised hover:text-text')}><I size={17} className={q.id === id ? 'text-blue-text' : ''} aria-hidden />{q.name}</button> })}</nav>
        <ToolView key={id} t={t} given={Object.fromEntries(params)} />
      </div>
    </>
  )
}

function ToolView({ t, given }: { t: Tool; given: Record<string, string> }) {
  const [text, setText] = useState<Record<string, string>>(() => Object.fromEntries(t.fields.map((f) => [f.id, given[f.id] !== undefined && Number.isFinite(Number(given[f.id])) ? given[f.id] : String(f.initial)])))
  const { slabs, setSlabs } = useWork()
  const add = useHistory((s) => s.add)
  const { fmt } = useMoney()
  const out = useMemo(() => {
    try {
      const v = Object.fromEntries(t.fields.map((f) => { const s = text[f.id]; let n: number | null = null; try { n = s.trim() ? evaluate(s).number : null } catch { /* reported below */ } if (n === null) throw new CalcError(`Enter a number for ${f.label.toLowerCase()}.`); return [f.id, n] }))
      return { r: runTool(t.id, v, t.id === 'tax' ? { slabs: slabs ?? DEFAULT_SLABS } : undefined), v }
    } catch (e) { return { error: e instanceof CalcError ? e.message : 'Those values could not be used together.' } }
  }, [text, t, slabs])
  const save = () => { if (!('r' in out) || !out.r) return; const h = out.r.headline; add({ kind: 'money', input: `${t.name}: ${t.fields.map((f) => `${f.label.toLowerCase()} ${f.kind === 'money' ? fmt(out.v[f.id], true) : f.options?.find((o) => o[0] === out.v[f.id])?.[1] ?? `${out.v[f.id]}${f.kind === 'percent' ? '%' : ''}`}`).join(', ')}`, result: `${h.label} ${h.kind === 'money' ? fmt(h.value) : `${Number(h.value.toFixed(2))}%`}`, checked: out.r.verification.status === 'verified', to: `/finance?tool=${t.id}&${new URLSearchParams(text)}` }); toast('Saved to history') }
  return (
    <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(18rem,23rem)_minmax(0,1fr)]">
      <Card title={t.name}>
        <p className="-mt-2 mb-5 text-muted">{t.blurb}</p>
        <div className="grid gap-5">{t.fields.map((f) => <Control key={f.id} f={f} value={text[f.id]} onChange={(v) => setText((s) => ({ ...s, [f.id]: v }))} />)}</div>
        {t.id === 'tax' && <Slabs slabs={slabs ?? DEFAULT_SLABS} custom={!!slabs} set={setSlabs} />}
        <Button className="mt-6 w-full" icon={Bookmark} onClick={save} disabled={!('r' in out)}>Save to history</Button>
      </Card>
      <div className="grid min-w-0 gap-5">
        <Card>{'r' in out && out.r ? <FinanceView r={out.r} /> : <ErrorNote>{out.error}</ErrorNote>}</Card>
        {'r' in out && out.r && <Card title="How it is worked out"><Tex block className="mb-5 text-muted">{t.formula}</Tex><Steps steps={out.r.steps} /></Card>}
        {'r' in out && out.r?.table && <Card title="Year by year"><DataTable tall head={out.r.table.columns} rows={out.r.table.rows.map((r) => r.map((c, i) => (typeof c === 'number' && i > 0 ? fmt(c, true) : c)))} /></Card>}
      </div>
    </div>
  )
}
function Control({ f, value, onChange }: { f: FieldDef; value: string; onChange: (v: string) => void }) {
  const { currency } = useMoney()
  const n = Number(value)
  const id = `f-${f.id}`
  if (f.options) return <Field label={f.label} hint={f.hint}><Select value={value} onChange={(e) => onChange(e.target.value)}>{f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
  const [lo, hi] = f.slider ?? [0, 100]
  const step = f.step ?? (f.kind === 'money' ? Math.max(1, 10 ** Math.floor(Math.log10(hi / 100))) : 1)
  const unit = f.kind === 'money' ? currency : f.kind === 'percent' ? '%' : f.kind === 'years' ? 'years' : ''
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-3"><label htmlFor={id} className="text-sm font-medium text-muted">{f.label}</label>
        <span className="flex items-center rounded-[0.65rem] border border-line bg-sunken focus-within:border-line-strong"><input id={id} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off" className="min-h-10 w-28 rounded-l-[0.65rem] bg-transparent px-3 text-right font-medium tabular-nums outline-none" />{unit && <span className="pr-3 text-sm text-faint">{unit}</span>}</span></div>
      {f.slider && <input type="range" aria-label={`${f.label} slider`} className="range" min={lo} max={Math.max(hi, Number.isFinite(n) ? n : 0)} step={step} value={Number.isFinite(n) ? n : lo} style={{ '--fill': `${Math.max(0, Math.min(100, ((n - lo) / (Math.max(hi, n || 0) - lo)) * 100))}%` } as React.CSSProperties} onChange={(e) => onChange(e.target.value)} />}
      {f.hint && <p className="text-sm text-faint">{f.hint}</p>}
    </div>
  )
}
function Slabs({ slabs, custom, set }: { slabs: Slab[]; custom: boolean; set: (s: Slab[] | null) => void }) {
  const change = (i: number, p: Partial<Slab>) => set(slabs.map((s, k) => (k === i ? { ...s, ...p } : s)))
  return (
    <fieldset className="mt-6 border-t border-line pt-5">
      <legend className="sr-only">Tax bands</legend>
      <div className="flex items-center justify-between"><p className="font-semibold">Tax bands</p>{custom && <Button size="sm" variant="ghost" onClick={() => set(null)}>Reset</Button>}</div>
      <p className="mb-3 text-sm text-muted">These start as India’s new-regime bands for 2025–26. Edit them for any country. Surcharges on very high incomes are not included.</p>
      <ul className="grid gap-2">{slabs.map((s, i) => <li key={i} className="grid grid-cols-[minmax(0,1fr)_5rem_auto] items-center gap-2">
        {s.upTo === null ? <span className="px-1 text-muted">Above that</span> : <Input aria-label={`Band ${i + 1} upper limit`} inputMode="numeric" value={s.upTo} onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, '')); change(i, { upTo: n }) }} />}
        <span className="flex items-center gap-1"><Input aria-label={`Band ${i + 1} rate`} type="number" min={0} max={100} value={s.rate} className="px-2 text-right" onChange={(e) => change(i, { rate: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} /><span className="text-faint">%</span></span>
        {s.upTo === null ? <span className="size-10" /> : <IconButton icon={Trash2} size={16} label={`Remove band ${i + 1}`} onClick={() => set(slabs.filter((_, k) => k !== i))} />}
      </li>)}</ul>
      {slabs.length < 12 && <Button size="sm" className="mt-3" icon={Plus} onClick={() => { const n = slabs.length - 1; const top = slabs[n - 1]?.upTo ?? 0; set([...slabs.slice(0, n), { upTo: top + 400000, rate: slabs[n].rate }, slabs[n]]) }}>Add a band</Button>}
    </fieldset>
  )
}

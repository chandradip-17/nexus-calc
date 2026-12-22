import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CircleCheck, Copy, Download, History as Icon, Repeat2, Search, Star, Trash2 } from 'lucide-react'
import { Button, btn, Card, Dialog, Empty, IconButton, Input, PageHeader, Segmented, Select } from '../components/ui.tsx'
import { copy, download } from '../lib/format.ts'
import { useTitle } from '../lib/hooks.ts'
import { toast, useHistory } from '../lib/store.ts'
import type { Entry, EntryKind } from '../lib/store.ts'
import { pretty } from '../engine/print.ts'

const KINDS: [EntryKind | 'all', string][] = [['all', 'Everything'], ['calculation', 'Calculations'], ['solution', 'Solutions'], ['money', 'Money'], ['statistics', 'Statistics'], ['conversion', 'Conversions'], ['programmer', 'Programmer']]
const day = (t: number) => { const d = new Date(t); const now = new Date(); const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); const n = Math.round((start(now) - start(d)) / 864e5); return n === 0 ? 'Today' : n === 1 ? 'Yesterday' : d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) }) }
/** Quotes every cell, and stops spreadsheets from running a cell that starts like a formula. */
const cell = (s: string) => `"${(/^[=+\-@\t\r]/.test(s) && !/^-?[\d.,]+$/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`

export default function History() {
  useTitle('History')
  const { entries, toggle, remove, clear, restore } = useHistory()
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<EntryKind | 'all'>('all')
  const [only, setOnly] = useState<'all' | 'fav'>('all')
  const [ask, setAsk] = useState(false)
  const list = useMemo(() => { const norm = (s: string) => pretty(s).toLowerCase().replace(/[\s,]/g, ''); const w = norm(q); return entries.filter((e) => (kind === 'all' || e.kind === kind) && (only === 'all' || e.favourite) && (!w || norm(`${e.input} ${e.result}`).includes(w))) }, [entries, q, kind, only])
  const days = useMemo(() => { const m = new Map<string, Entry[]>(); for (const e of list) { const d = day(e.at); m.set(d, [...(m.get(d) ?? []), e]) } return [...m] }, [list])
  const save = (as: 'csv' | 'json') => { const stamp = new Date().toISOString().slice(0, 10); if (as === 'csv') download(`nexus-history-${stamp}.csv`, `\ufeffWhen,Type,Input,Result,Checked,Favourite\r\n${list.map((e) => [new Date(e.at).toISOString(), e.kind, e.input, e.result, e.checked ? 'yes' : 'no', e.favourite ? 'yes' : 'no'].map(cell).join(',')).join('\r\n')}`, 'text/csv'); else download(`nexus-history-${stamp}.json`, JSON.stringify(list.map(({ id: _, to: __, ...e }) => ({ ...e, at: new Date(e.at).toISOString() })), null, 2), 'application/json'); toast(`Exported ${list.length} ${list.length === 1 ? 'entry' : 'entries'}`) }
  const favs = entries.filter((e) => e.favourite).length
  const wipe = (keep: boolean) => { const old = entries; clear(keep); setAsk(false); toast('History cleared', { label: 'Undo', run: () => restore(old) }) }
  return (
    <>
      <PageHeader title="History" actions={entries.length > 0 && <><Button size="sm" icon={Download} disabled={!list.length} onClick={() => save('csv')}>CSV</Button><Button size="sm" icon={Download} disabled={!list.length} onClick={() => save('json')}>JSON</Button><Button size="sm" variant="ghost" icon={Trash2} onClick={() => setAsk(true)}>Clear</Button></>}>Kept in this browser only.</PageHeader>
      {!entries.length ? <Card><Empty icon={Icon} title="Your history is empty" action={<Link className={btn('primary')} to="/calculator">Open the calculator</Link>}>Calculations, solutions and saved results will collect here.</Empty></Card> : <>
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-80"><Search size={17} className="absolute top-1/2 left-3 -translate-y-1/2 text-faint" aria-hidden /><Input type="search" aria-label="Search history" placeholder="Search history" value={q} onChange={(e) => setQ(e.target.value)} className="pl-10" /></div>
          <Select aria-label="Type" value={kind} onChange={(e) => setKind(e.target.value as EntryKind)} className="w-auto">{KINDS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</Select>
          <Segmented size="sm" label="Show" value={only} onChange={setOnly} options={[['all', 'All'], ['fav', `Favourites (${favs})`]]} />
        </div>
        {!list.length ? <Card><Empty icon={Search} title="Nothing matches" action={<Button onClick={() => { setQ(''); setKind('all'); setOnly('all') }}>Show everything</Button>} /></Card> : days.map(([d, es]) => (
          <section key={d} className="mb-6"><h2 className="mb-2 text-sm font-medium text-muted">{d}</h2>
            <ul className="card divide-y divide-line">{es.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
                <div className="min-w-0 flex-1 basis-60"><p className="font-mono text-sm text-muted [overflow-wrap:anywhere]">{pretty(e.input)}</p><p className="mt-0.5 flex items-start gap-2 font-mono text-lg [overflow-wrap:anywhere]">{e.checked && <CircleCheck size={16} className="mt-1.5 shrink-0 text-cyan-text" aria-label="Checked" />}<span className="min-w-0">{pretty(e.result)}</span></p></div>
                <time dateTime={new Date(e.at).toISOString()} className="text-sm text-faint">{new Date(e.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</time>
                <div className="flex max-sm:ml-auto">
                  <Link to={e.to} aria-label={`Use again: ${e.input}`} title="Use again" className="grid size-10 place-items-center rounded-[0.65rem] text-muted transition-colors hover:bg-raised hover:text-text"><Repeat2 size={18} aria-hidden /></Link>
                  <IconButton icon={Copy} label="Copy result" onClick={async () => toast((await copy(e.result)) ? 'Copied' : 'Your browser blocked copying')} />
                  <IconButton icon={Star} label={e.favourite ? 'Remove from favourites' : 'Add to favourites'} active={e.favourite} onClick={() => toggle(e.id)} />
                  <IconButton icon={Trash2} label="Delete" onClick={() => { const old = entries; remove(e.id); toast('Deleted', { label: 'Undo', run: () => restore(old) }) }} />
                </div>
              </li>
            ))}</ul>
          </section>
        ))}
      </>}
      <Dialog open={ask} onClose={() => setAsk(false)} title="Clear history?"><p className="text-muted">This removes {entries.length} {entries.length === 1 ? 'entry' : 'entries'} from this browser.</p><div className="mt-6 flex flex-wrap justify-end gap-2"><Button variant="ghost" onClick={() => setAsk(false)}>Cancel</Button>{favs > 0 && <Button onClick={() => wipe(true)}>Keep favourites</Button>}<Button variant="danger" onClick={() => wipe(false)}>Clear everything</Button></div></Dialog>
    </>
  )
}

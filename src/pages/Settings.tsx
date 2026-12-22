import { useState } from 'react'
import { Download, RefreshCw, Trash2 } from 'lucide-react'
import { evaluate } from '../engine/core.ts'
import { Button, Card, Dialog, PageHeader, Segmented, Select, Switch } from '../components/ui.tsx'
import { CURRENCIES, download, money, useGroup } from '../lib/format.ts'
import { refreshAi, useAi, useTitle } from '../lib/hooks.ts'
import { KEYS, toast, useSettings } from '../lib/store.ts'

export default function Settings() {
  useTitle('Settings')
  const s = useSettings()
  const ai = useAi()
  const g = useGroup()
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const Row = (label: string, control: React.ReactNode, hint?: string) => <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2"><div><p className="font-medium">{label}</p>{hint && <p className="text-sm text-muted">{hint}</p>}</div>{control}</div>
  const backup = () => { download(`nexus-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(Object.fromEntries(KEYS.map((k) => [k, JSON.parse(localStorage.getItem(k) ?? 'null')])), null, 2), 'application/json'); toast('Your data was saved to a file') }
  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings">Changes apply straight away and stay on this device.</PageHeader>
      <div className="grid gap-5">
        <Card title="Appearance">{Row('Theme', <Segmented size="sm" label="Theme" value={s.theme} onChange={(theme) => s.set({ theme })} options={[['dark', 'Dark'], ['light', 'Light'], ['system', 'System']]} />)}</Card>
        <Card title="Calculating"><div className="grid gap-5">
          {Row('Angles', <Segmented size="sm" label="Angles" value={s.angle} onChange={(angle) => s.set({ angle })} options={[['deg', 'Degrees'], ['rad', 'Radians']]} />, 'Graphs and calculus always use radians.')}
          {Row('Digits shown', <Select aria-label="Digits shown" value={s.digits} onChange={(e) => s.set({ digits: Number(e.target.value) })} className="w-28">{[6, 8, 10, 12, 16, 20, 30].map((n) => <option key={n}>{n}</option>)}</Select>, `One third reads ${evaluate('1/3', { digits: s.digits }).text}. The full value is always kept.`)}
          {Row('Separators', <Select aria-label="Separators" value={s.grouping} onChange={(e) => s.set({ grouping: e.target.value as 'match' })} className="w-52"><option value="match">Match currency</option><option value="indian">Indian (12,34,567)</option><option value="western">Western (1,234,567)</option><option value="none">None</option></Select>, `Preview: ${g('1234567.89')}`)}
          {Row('Currency', <Select aria-label="Currency" value={s.currency} onChange={(e) => s.set({ currency: e.target.value })} className="w-28">{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select>, `Preview: ${money(1234567.5, s.currency)}`)}
          {Row('Explanations', <Segmented size="sm" label="Explanations" value={s.level} onChange={(level) => s.set({ level })} options={[['standard', 'Standard'], ['simple', 'Like I’m 12']]} />)}
        </div></Card>
        <Card title="Assistant and voice"><div className="grid gap-4">
          <Switch label="Use the connected language model" disabled={!ai} checked={s.useModel && !!ai} onChange={(useModel) => s.set({ useModel })} hint={ai ? `Connected to ${ai.model}. Your questions and photos are sent to it. When off, everything is answered on this device.` : ai === undefined ? 'Checking the server' : 'None is connected. The built-in engine answers everything. The README explains how to add a key on the server.'} />
          {!ai && <div><Button size="sm" icon={RefreshCw} busy={busy} onClick={async () => { setBusy(true); await refreshAi(); setBusy(false) }}>Check again</Button></div>}
          <Switch label="Read answers aloud" checked={s.speak} onChange={(speak) => s.set({ speak })} hint="Uses your device’s own voice." />
          <p className="text-sm text-muted">Speech input is handled by your browser. In Chrome and Edge that means the audio goes to the browser maker’s servers.</p>
        </div></Card>
        <Card title="Your data"><div className="grid gap-5">
          {Row('Back up', <Button size="sm" icon={Download} onClick={backup}>Download</Button>, 'Settings, history, variables, conversations and progress in one file.')}
          {Row('Show the introduction again', <Button size="sm" onClick={() => s.set({ onboarded: false })}>Show it</Button>)}
          {Row('Erase everything', <Button size="sm" variant="danger" icon={Trash2} onClick={() => setAsk(true)}>Erase</Button>, 'Removes all of the above from this browser.')}
        </div></Card>
      </div>
      <Dialog open={ask} onClose={() => setAsk(false)} title="Erase everything?"><p className="text-muted">This deletes your settings, history, saved variables, conversations and challenge progress from this browser. It cannot be undone.</p><div className="mt-6 flex justify-end gap-2"><Button variant="ghost" onClick={() => setAsk(false)}>Cancel</Button><Button variant="danger" onClick={() => { KEYS.forEach((k) => localStorage.removeItem(k)); location.assign('/calculator') }}>Erase</Button></div></Dialog>
    </div>
  )
}

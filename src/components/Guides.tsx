import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CURRENCIES } from '../lib/format.ts'
import { ALL, MOD } from '../lib/nav.ts'
import { useSettings } from '../lib/store.ts'
import { Button, Dialog, Field, Kbd, Segmented, Select } from './ui.tsx'
import { Tex } from './Tex.tsx'

const KEYS: [string, [string[], string][]][] = [
  ['Anywhere', [[[MOD, 'K'], 'Open the command bar'], [['?'], 'Show these shortcuts'], [['Alt', '1–9'], 'Jump to a page']]],
  ['Calculator', [[['0–9', '+ − * /'], 'Type straight away, no clicking first'], [['Enter'], 'Work it out'], [['Esc'], 'Clear'], [['Backspace'], 'Delete the last character'], [['↑', '↓'], 'Step through earlier calculations'], [[MOD, 'E'], 'Explain the result']]],
  ['Graph Studio', [[['← ↑ → ↓'], 'Move the view'], [['+', '−'], 'Zoom'], [['0'], 'Fit the curves']]],
]
export function Shortcuts({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Keyboard shortcuts" wide>
      <div className="grid gap-6 sm:grid-cols-2">
        {KEYS.map(([name, rows]) => <section key={name}><h3 className="mb-2 font-semibold">{name}</h3><dl className="grid gap-2">{rows.map(([k, what]) => <div key={what} className="flex items-center justify-between gap-4 text-[0.95rem]"><dt className="text-muted">{what}</dt><dd className="flex shrink-0 gap-1">{k.map((q) => <Kbd key={q}>{q}</Kbd>)}</dd></div>)}</dl></section>)}
        <section><h3 className="mb-2 font-semibold">Pages</h3><dl className="grid gap-2">{ALL.filter((n) => n.key).map((n) => <div key={n.to} className="flex items-center justify-between text-[0.95rem]"><dt className="text-muted">{n.name}</dt><dd className="flex gap-1"><Kbd>Alt</Kbd><Kbd>{n.key}</Kbd></dd></div>)}</dl></section>
      </div>
    </Dialog>
  )
}

export function Onboarding() {
  const s = useSettings()
  const go = useNavigate()
  const [step, setStep] = useState(0)
  const finish = () => s.set({ onboarded: true })
  return (
    <Dialog open={!s.onboarded} onClose={finish} title={step === 0 ? 'Set it up your way' : 'How to read an answer'}>
      {step === 0 ? (
        <div className="grid gap-5">
          <p className="text-muted">Three choices, all changeable later in Settings.</p>
          <div><p className="mb-1.5 text-sm font-medium text-muted">Angles</p><Segmented className="w-full" label="Angles" value={s.angle} onChange={(angle) => s.set({ angle })} options={[['deg', 'Degrees'], ['rad', 'Radians']]} /></div>
          <Field label="Currency"><Select value={s.currency} onChange={(e) => s.set({ currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c} value={c}>{c} ({new Intl.DisplayNames('en', { type: 'currency' }).of(c)})</option>)}</Select></Field>
          <div><p className="mb-1.5 text-sm font-medium text-muted">Theme</p><Segmented className="w-full" label="Theme" value={s.theme} onChange={(theme) => s.set({ theme })} options={[['dark', 'Dark'], ['light', 'Light'], ['system', 'System']]} /></div>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={finish}>Skip</Button><Button variant="primary" onClick={() => setStep(1)}>Continue</Button></div>
        </div>
      ) : (
        <div className="grid gap-5">
          <div className="rounded-xl bg-sunken p-4"><Tex block className="text-muted">{'0.1 + 0.2'}</Tex><p className="mt-1 font-mono text-2xl">= 0.3</p><p className="mt-3 text-sm font-medium text-cyan-text">Checked two ways</p></div>
          <p className="text-muted">Each answer is worked out a second time by a different method. Open the line under any answer to see what was compared. If the methods cannot confirm each other, it says that instead.</p>
          <p className="text-muted">Press <Kbd>?</Kbd> at any time for shortcuts, or <Kbd>{MOD}</Kbd> <Kbd>K</Kbd> to find anything.</p>
          <div className="flex flex-wrap justify-end gap-2"><Button variant="ghost" onClick={() => { finish(); go('/demo') }}>Watch the demo</Button><Button variant="primary" onClick={finish}>Start calculating</Button></div>
        </div>
      )}
    </Dialog>
  )
}

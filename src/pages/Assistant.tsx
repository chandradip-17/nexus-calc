import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowUp, Bot, Camera, CircleAlert, Mic, Square, Trash2 } from 'lucide-react'
import { ResultCard } from '../components/Results.tsx'
import { Prose } from '../components/Tex.tsx'
import { btn, cx, IconButton, Switch } from '../components/ui.tsx'
import { send, stop } from '../lib/chat.ts'
import { useAi, useOnline, useTitle } from '../lib/hooks.ts'
import { toast, useChat, useSettings } from '../lib/store.ts'
import type { Message } from '../lib/store.ts'
import { useVoice } from '../lib/voice.ts'

const STARTERS = ['Solve x² − 5x + 6 = 0', 'Compound interest on ₹50,000 at 8% for 5 years', 'Find the derivative of x² + 3x', 'Is 2 + 3 × 4 = 20?', 'Calculate my monthly EMI', 'Explain the Pythagorean theorem']
export default function Assistant() {
  useTitle('AI Assistant')
  const { messages, tutor, setTutor, reset } = useChat()
  const { useModel } = useSettings()
  const ai = useAi()
  const online = useOnline()
  const [params, setParams] = useSearchParams()
  const [text, setText] = useState('')
  const box = useRef<HTMLTextAreaElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const model = !!ai && online && useModel
  const busy = messages.some((m) => m.pending)
  const submit = (t: string) => { const q = t.trim(); if (!q || busy) return; setText(''); void send(q, model); if (matchMedia('(pointer: fine)').matches) box.current?.focus() }
  const voice = useVoice(submit)
  const asked = useRef('')
  useEffect(() => { const q = params.get('q'); if (q && ai !== undefined && asked.current !== q) { asked.current = q; setParams({}, { replace: true }); submit(q) } if (!q) asked.current = '' }, [params, ai])
  const last = messages[messages.length - 1]
  const seen = useRef(messages.length)
  useEffect(() => { if (messages.length > seen.current) end.current?.scrollIntoView({ block: messages[messages.length - 1]?.role === 'user' ? 'end' : 'nearest', behavior: 'smooth' }); seen.current = messages.length }, [messages.length])
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-13.5rem)] max-w-3xl flex-col lg:min-h-[calc(100dvh-9rem)]">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-semibold">AI Assistant</h1><p className="text-sm text-muted">{ai === undefined ? 'Checking what is available' : model ? `${ai!.model} writes, the NEXUS engine calculates` : 'Answered by the engine in your browser'}</p></div>
        <div className="flex items-center gap-3"><div className="[&_label]:gap-2.5"><Switch label="Tutor mode" checked={tutor} onChange={setTutor} /></div>{messages.length > 0 && <IconButton icon={Trash2} label="Clear the conversation" onClick={() => { const old = useChat.getState(); stop(); reset(); toast('Conversation cleared', { label: 'Undo', run: () => useChat.setState({ messages: old.messages.filter((m) => !m.pending), ctx: old.ctx }) }) }} />}</div>
      </header>
      {!messages.length ? (
        <div className="my-auto grid gap-6 pb-10">
          <div><Bot size={30} className="text-violet-text" aria-hidden /><p className="mt-3 max-w-[22ch] text-3xl font-semibold tracking-tight">What would you like to work out?</p><p className="mt-2 max-w-[52ch] text-muted">Ask in your own words. Every number comes from the calculation engine, never from a guess. {tutor && 'Tutor mode shows one step at a time.'}</p></div>
          <ul className="grid gap-2 sm:grid-cols-2">{STARTERS.map((s) => <li key={s}><button type="button" onClick={() => submit(s)} className="min-h-12 w-full rounded-xl border border-line bg-surface px-4 py-2.5 text-left transition-colors hover:border-line-strong">{s}</button></li>)}</ul>
        </div>
      ) : (
        <ol className="grid flex-1 content-start gap-7 pb-8" aria-live="polite" aria-busy={busy}>{messages.map((m) => <li key={m.id}><Bubble m={m} tutor={tutor} /></li>)}
          {last?.role === 'assistant' && !last.pending && !!last.followUps?.length && <li className="flex flex-wrap gap-2">{last.followUps.map((f) => <button key={f} type="button" onClick={() => submit(f)} className="min-h-9 rounded-full border border-line-strong px-3.5 text-sm font-medium text-violet-text transition-colors hover:bg-violet-soft">{f}</button>)}</li>}
        </ol>
      )}
      <div ref={end} className="scroll-mb-40" />
      <form onSubmit={(e) => { e.preventDefault(); submit(text) }} className="sticky bottom-[4.5rem] z-10 rounded-2xl border border-line-strong bg-raised p-2 shadow-card lg:bottom-4">
        {(voice.listening || voice.error) && <p role="status" className={cx('px-3 pt-1.5 text-sm', voice.error ? 'text-red-text' : 'text-violet-text')}>{voice.error || voice.interim || 'Listening'}</p>}
        <div className="flex items-end gap-1">
          <textarea ref={box} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(text) } }} rows={1} maxLength={4000} aria-label="Your question" placeholder={messages.length ? 'Ask a follow-up' : 'Ask a maths question'} className="field-sizing-content max-h-40 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 outline-none placeholder:text-faint" />
          <Link to="/camera" aria-label="Solve from a photo" title="Solve from a photo" className="grid size-10 place-items-center rounded-[0.65rem] text-muted transition-colors hover:text-text max-sm:hidden"><Camera size={19} aria-hidden /></Link>
          <IconButton icon={Mic} label={voice.listening ? 'Stop listening' : 'Speak'} active={voice.listening} onClick={voice.start} />
          {busy ? <button type="button" aria-label="Stop" onClick={stop} className={btn('soft', 'sm', 'size-10 px-0')}><Square size={15} aria-hidden /></button> : <button type="submit" aria-label="Send" disabled={!text.trim()} className={btn('primary', 'sm', 'size-10 px-0')}><ArrowUp size={19} aria-hidden /></button>}
        </div>
      </form>
    </div>
  )
}
function Bubble({ m, tutor }: { m: Message; tutor: boolean }) {
  if (m.role === 'user') return <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-blue-soft px-4 py-2.5 whitespace-pre-wrap [overflow-wrap:anywhere]"><span className="sr-only">You: </span>{m.text}</p>
  const spoil = tutor && m.source === 'engine' && m.cards?.some((c) => c.type === 'solution')
  return (
    <div className="rise grid gap-4"><span className="sr-only">NEXUS: </span>
      {m.notice && <p className="flex gap-2 text-sm text-amber-text"><CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />{m.notice}</p>}
      {m.pending && !m.text ? <p className="text-muted"><span className="breathe inline-block">{m.cards?.length ? 'Checking the result' : 'Thinking it through'}</span></p> : <div className="[overflow-wrap:anywhere]"><Prose>{spoil ? 'Let us take it one step at a time. Try the next step yourself before you open it.' : m.text}</Prose></div>}
      {m.cards?.map((c, i) => <div key={i} className="card p-5"><ResultCard card={c} tutor={tutor} /></div>)}
      {!!m.unconfirmed?.length && <p className="flex gap-2 rounded-xl bg-amber-soft px-4 py-3 text-sm text-amber-text"><CircleAlert size={17} className="mt-0.5 shrink-0" aria-hidden /><span>The engine did not produce {m.unconfirmed.length > 1 ? 'these figures' : 'this figure'}: <span className="font-mono">{m.unconfirmed.slice(0, 5).join(', ')}</span>. Check before relying on {m.unconfirmed.length > 1 ? 'them' : 'it'}.</span></p>}
    </div>
  )
}

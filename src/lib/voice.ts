import { useEffect, useRef, useState } from 'react'

interface Rec { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; abort(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null }
type W = Window & { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }
const Recognition = typeof window === 'undefined' ? undefined : (window as W).SpeechRecognition ?? (window as W).webkitSpeechRecognition
export const voiceSupported = !!Recognition

const REASONS: Record<string, string> = {
  'not-allowed': 'The microphone is blocked. Allow it in your browser’s site settings.', 'service-not-allowed': 'This browser does not allow speech recognition here.', 'no-speech': 'I did not hear anything. Try again.', network: 'Speech recognition needs an internet connection in this browser.', 'audio-capture': 'No microphone was found.',
}
export function useVoice(onFinal: (text: string) => void) {
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [error, setError] = useState('')
  const rec = useRef<Rec | null>(null)
  const done = useRef(onFinal)
  done.current = onFinal
  useEffect(() => () => rec.current?.abort(), [])
  const start = () => {
    if (!Recognition) { setError('This browser has no speech recognition. Chrome, Edge and Safari do.'); return }
    if (rec.current) { rec.current.stop(); return }
    const r = new Recognition()
    r.lang = navigator.language || 'en-US'; r.interimResults = true; r.continuous = false
    setError(''); setInterim('')
    r.onresult = (e) => {
      const last = e.results[e.results.length - 1]
      const text = Array.from(e.results, (q) => q[0].transcript).join(' ').trim()
      setInterim(text)
      if (last.isFinal && text) done.current(text)
    }
    r.onerror = (e) => { if (e.error !== 'aborted') setError(REASONS[e.error] ?? 'Speech recognition stopped unexpectedly.') }
    r.onend = () => { rec.current = null; setListening(false); setInterim('') }
    rec.current = r
    try { r.start(); setListening(true) } catch { rec.current = null; setError('Speech recognition could not start.') }
  }
  return { listening, interim, error, start, clearError: () => setError('') }
}
export function speak(text: string) {
  if (!('speechSynthesis' in window)) return
  speechSynthesis.cancel()
  speechSynthesis.speak(new SpeechSynthesisUtterance(text.replace(/−|(?<=^|\s|\()-(?=\d)/g, 'minus ').replace(/×/g, ' times ').replace(/\^2\b|²/g, ' squared').replace(/\^3\b|³/g, ' cubed').replace(/\^/g, ' to the power ').replace(/√/g, ' root ')))
}

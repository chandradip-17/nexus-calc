/** Everything the app remembers. It lives in this browser and nowhere else. */
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { Angle } from '../engine/core.ts'
import type { Slab } from '../engine/finance.ts'
import type { Card, Context } from '../assistant/types.ts'
import type { Difficulty } from '../engine/challenges.ts'

/** A full or blocked localStorage must never break the calculator. */
const storage = createJSONStorage(() => ({
  getItem: (k) => { try { return localStorage.getItem(k) } catch { return null } },
  setItem: (k, v) => { try { localStorage.setItem(k, v) } catch { /* This session still works; it just will not be remembered. */ } },
  removeItem: (k) => { try { localStorage.removeItem(k) } catch { /* same */ } },
}))
const uid = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`

export interface Settings { theme: 'dark' | 'light' | 'system'; angle: Angle; currency: string; digits: number; grouping: 'match' | 'indian' | 'western' | 'none'; level: 'standard' | 'simple'; speak: boolean; onboarded: boolean; useModel: boolean }
export const DEFAULTS: Settings = { theme: 'dark', angle: 'deg', currency: 'INR', digits: 12, grouping: 'match', level: 'standard', speak: false, onboarded: false, useModel: true }
export const useSettings = create<Settings & { set: (p: Partial<Settings>) => void }>()(persist((set) => ({ ...DEFAULTS, set }), { name: 'nexus-settings', storage }))

export type EntryKind = 'calculation' | 'solution' | 'money' | 'statistics' | 'conversion' | 'programmer'
export interface Entry { id: string; at: number; kind: EntryKind; input: string; result: string; latex?: string; checked: boolean; favourite: boolean; /** Where reuse goes. */ to: string }
const LIMIT = 500
interface HistoryState { entries: Entry[]; add: (e: Omit<Entry, 'id' | 'at' | 'favourite'>) => string; toggle: (id: string) => void; remove: (id: string) => void; clear: (keepFavourites: boolean) => void; restore: (e: Entry[]) => void }
export const useHistory = create<HistoryState>()(persist((set, get) => ({
  entries: [],
  add: (e) => {
    const last = get().entries[0]
    if (last && last.input === e.input && last.result === e.result && last.kind === e.kind) { set({ entries: [{ ...last, at: Date.now() }, ...get().entries.slice(1)] }); return last.id }
    const id = uid()
    const all = [{ ...e, id, at: Date.now(), favourite: false }, ...get().entries]
    set({ entries: all.length > LIMIT ? all.filter((q, i) => q.favourite || i < LIMIT) : all })
    return id
  },
  toggle: (id) => set({ entries: get().entries.map((e) => (e.id === id ? { ...e, favourite: !e.favourite } : e)) }),
  remove: (id) => set({ entries: get().entries.filter((e) => e.id !== id) }),
  clear: (keep) => set({ entries: keep ? get().entries.filter((e) => e.favourite) : [] }),
  restore: (entries) => set({ entries }),
}), { name: 'nexus-history', storage }))

interface MemoryState { vars: Record<string, string>; saved: { name: string; expr: string }[]; m: string | null; setVar: (n: string, v: string) => void; removeVar: (n: string) => void; save: (name: string, expr: string) => void; unsave: (name: string) => void; setM: (v: string | null) => void }
export const useMemory = create<MemoryState>()(persist((set, get) => ({
  vars: {}, saved: [], m: null,
  setVar: (n, v) => set({ vars: { ...get().vars, [n]: v } }),
  removeVar: (n) => set({ vars: Object.fromEntries(Object.entries(get().vars).filter(([k]) => k !== n)) }),
  save: (name, expr) => set({ saved: [{ name, expr }, ...get().saved.filter((s) => s.name !== name)].slice(0, 100) }),
  unsave: (name) => set({ saved: get().saved.filter((s) => s.name !== name) }),
  setM: (m) => set({ m }),
}), { name: 'nexus-memory', storage }))

export interface Message { id: string; role: 'user' | 'assistant'; text: string; cards?: Card[]; followUps?: string[]; source?: 'engine' | 'llm'; model?: string; unconfirmed?: string[]; notice?: string; pending?: boolean }
interface ChatState { messages: Message[]; ctx: Context; tutor: boolean; push: (m: Omit<Message, 'id'>) => string; patch: (id: string, p: Partial<Message> | ((m: Message) => Partial<Message>)) => void; setCtx: (c: Context) => void; setTutor: (t: boolean) => void; reset: () => void }
export const useChat = create<ChatState>()(persist((set, get) => ({
  messages: [], ctx: {}, tutor: false,
  push: (m) => { const id = uid(); set({ messages: [...get().messages, { ...m, id }].slice(-60) }); return id },
  patch: (id, p) => set({ messages: get().messages.map((m) => (m.id === id ? { ...m, ...(typeof p === 'function' ? p(m) : p) } : m)) }),
  setCtx: (ctx) => set({ ctx }), setTutor: (tutor) => set({ tutor }), reset: () => set({ messages: [], ctx: {} }),
}), { name: 'nexus-chat', storage, merge: (saved, now) => { const s = { ...now, ...(saved as object) }; return { ...s, messages: s.messages.filter((m) => !m.pending) } } }))

export interface Round { at: number; difficulty: Difficulty; score: number; correct: number; total: number; topics: Record<string, [right: number, asked: number]> }
export const useProgress = create<{ rounds: Round[]; add: (r: Round) => void; clear: () => void }>()(persist((set, get) => ({ rounds: [], add: (r) => set({ rounds: [r, ...get().rounds].slice(0, 200) }), clear: () => set({ rounds: [] }) }), { name: 'nexus-progress', storage }))

interface WorkState { slabs: Slab[] | null; setSlabs: (s: Slab[] | null) => void; rates: { date: string; rates: Record<string, number> } | null; setRates: (r: { date: string; rates: Record<string, number> }) => void; fns: string[]; setFns: (f: string[]) => void }
export const useWork = create<WorkState>()(persist((set) => ({ slabs: null, setSlabs: (slabs) => set({ slabs }), rates: null, setRates: (rates) => set({ rates }), fns: ['x^2 - 4x + 3'], setFns: (fns) => set({ fns }) }), { name: 'nexus-work', storage }))

export const KEYS = ['nexus-settings', 'nexus-history', 'nexus-memory', 'nexus-chat', 'nexus-progress', 'nexus-work']

/* ------------------------------------------------------------------ toasts */
interface Toast { id: number; text: string; action?: { label: string; run: () => void } }
export const useToasts = create<{ toasts: Toast[]; dismiss: (id: number) => void }>((set, get) => ({ toasts: [], dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }) }))
let n = 0
export function toast(text: string, action?: Toast['action']) {
  const id = ++n
  useToasts.setState((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, action }] }))
  setTimeout(() => useToasts.getState().dismiss(id), action ? 7000 : 3200)
}

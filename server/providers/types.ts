import type { Card } from '../../src/assistant/types.ts'

export interface Turn { role: 'user' | 'assistant'; text: string }
export interface Image { mediaType: 'image/png' | 'image/jpeg' | 'image/webp'; data: string }
export type Emit = (e: { type: 'text'; text: string } | { type: 'tool'; name: string; ok: boolean; cards: Card[] }) => void

export interface Provider {
  id: string
  model: string
  /** Answers the conversation, calling the engine as often as needed. Resolves to all prose written. */
  chat(system: string, turns: Turn[], onTool: (name: string, input: unknown) => { ok: boolean; content: string }, emit: Emit, signal: AbortSignal): Promise<string>
  /** Transcribes the maths in a photo. */
  read(image: Image, signal: AbortSignal): Promise<{ expression: string; confident: boolean }>
}
/** A failure worth showing to the person, in words they can act on. */
export class ProviderError extends Error {
  status: number
  constructor(message: string, status = 502) { super(message); this.status = status }
}
export const READ_PROMPT = 'Transcribe the maths problem in this picture into one line of plain text. Use ^ for powers, * for multiplication, / for fractions with brackets where needed, sqrt() for roots, and ; between separate equations. Do not solve it. If there is no maths, return an empty expression. Set confident to false when any symbol is hard to read.'
export const MAX_ROUNDS = 8

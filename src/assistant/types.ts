import type { EvalResult } from '../engine/core.ts'
import type { Explanation } from '../engine/explain.ts'
import type { FinanceResult } from '../engine/finance.ts'
import type { Solution } from '../engine/types.ts'

/** Structured, engine-computed content shown beneath an answer. */
export type Card =
  | { type: 'evaluation'; result: EvalResult; explanation: Explanation }
  | { type: 'solution'; solution: Solution }
  | { type: 'finance'; toolId: string; name: string; values: Record<string, number>; result: FinanceResult }
  | { type: 'formula'; ids: string[] }
  | { type: 'plot'; fns: string[] }

export interface Reply {
  text: string
  cards: Card[]
  followUps: string[]
  source: 'engine' | 'llm'
  model?: string
  /** Figures in an LLM's prose that no engine result or user input accounts for. */
  unconfirmed?: string[]
}
export interface Context {
  /** What "it", "that" and "this" refer to. */
  last?: { kind: 'evaluation'; expr: string } | { kind: 'solution'; solution: Solution } | { kind: 'finance'; toolId: string; values: Record<string, number>; terms?: number[] } | { kind: 'formula'; id: string }
  pending?: { toolId: string; values: Record<string, number>; missing: string[] }
  methodIndex?: number
}

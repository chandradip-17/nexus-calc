import type { Verification } from './core.ts'

export interface Step { title: string; detail?: string; latex?: string }
export interface Method { name: string; steps: Step[] }
/** The common shape of every worked answer, whoever asked for it. */
export interface Solution {
  title: string
  problemLatex: string
  answerLatex: string
  answerText: string
  /** Decimal reading of an exact answer. */
  approx?: string
  methods: Method[]
  verification: Verification
  notes: string[]
  /** An expression in x worth plotting. */
  plot?: string[]
}

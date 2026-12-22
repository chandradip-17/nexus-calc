import katex from 'katex'
import { useMemo } from 'react'
import { cx } from './ui.tsx'

const render = (latex: string, display: boolean) => { try { return katex.renderToString(latex, { displayMode: display, throwOnError: false, strict: 'ignore', trust: false, maxExpand: 500 }) } catch { return '' } }
/** Typeset maths. KaTeX also emits MathML, which screen readers use. */
export function Tex({ children, block, className }: { children: string; block?: boolean; className?: string }) {
  const html = useMemo(() => render(children, !!block), [children, block])
  if (!html) return <code className={className}>{children}</code>
  return block ? <div className={cx('math-scroll', className)} dangerouslySetInnerHTML={{ __html: html }} /> : <span className={className} dangerouslySetInnerHTML={{ __html: html }} />
}

/** Assistant prose: bold, short lists and $maths$. Everything else stays literal text. */
export function Prose({ children }: { children: string }) {
  const inline = (s: string) => s.split(/(\$\$[^$]+\$\$|\$[^$\n]+\$|\*\*[^*]+\*\*|`[^`]+`)/g).map((p, i) =>
    /^\$\$?[^$]+\$\$?$/.test(p) && !/^\$\d[\d,.]*\s/.test(p) ? <Tex key={i}>{p.replace(/^\$+|\$+$/g, '')}</Tex> : p.startsWith('**') && p.endsWith('**') && p.length > 4 ? <strong key={i}>{p.slice(2, -2)}</strong> : p.startsWith('`') && p.endsWith('`') && p.length > 2 ? <code key={i} className="font-mono text-[0.93em]">{p.slice(1, -1)}</code> : p)
  return (
    <div className="prose-chat">
      {children.trim().split(/\n{2,}/).map((block, i) => {
        const lines = block.split('\n').map((l) => l.replace(/^#{1,4}\s+(.+)$/, '**$1**'))
        return lines.every((l) => /^\s*(?:[-*]|\d+[.)])\s/.test(l)) ? <ul key={i}>{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*(?:[-*]|\d+[.)])\s+/, ''))}</li>)}</ul> : <p key={i}>{lines.map((l, j) => <span key={j}>{j > 0 && <br />}{inline(l)}</span>)}</p>
      })}
    </div>
  )
}

import { Component } from 'react'
import type { ReactNode } from 'react'
import { RotateCcw } from 'lucide-react'
import { Button } from './ui.tsx'

export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error) { console.error(error) }
  componentDidUpdate(prev: { resetKey?: string }) { if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null }) }
  render() {
    if (!this.state.error) return this.props.children
    const stale = /dynamically imported module|Failed to fetch|importing a module/i.test(this.state.error.message)
    return (
      <div role="alert" className="mx-auto grid max-w-md gap-4 px-6 py-20 text-center">
        <h1 className="text-2xl font-semibold">{stale ? 'This page did not load' : 'This page ran into a problem'}</h1>
        <p className="text-muted">{stale ? 'The connection dropped, or a newer version is out. Reloading usually fixes it.' : 'Your history and settings are safe. Reload to carry on.'}</p>
        <div><Button variant="primary" icon={RotateCcw} onClick={() => location.reload()}>Reload</Button></div>
      </div>
    )
  }
}

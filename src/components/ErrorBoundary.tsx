import { Component, type ErrorInfo, type ReactNode } from 'react'

// When a screen crashes while rendering, this shows a card with the error
// message instead of a blank white page, so the phone can always say what
// went wrong. Wrap the app root with it.
interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Calbud crashed:', error, info.componentStack)
  }

  render(): ReactNode {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div className="min-h-screen bg-cream text-ink flex items-center justify-center p-4">
        <div className="max-w-sm w-full bg-card rounded-3xl shadow-card border border-line p-5 space-y-3">
          <h1 className="text-xl font-extrabold text-ink">Calbud hit a problem</h1>
          <p className="text-sm text-muted">A screen crashed instead of going blank. Screenshot this card and send it along — the line below is the error.</p>
          <pre className="text-xs text-danger whitespace-pre-wrap break-words">{error.message}</pre>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => location.reload()}
              className="px-4 py-2 bg-game-accent text-white rounded-2xl font-bold">
              Reload
            </button>
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              className="px-4 py-2 bg-card border border-line rounded-2xl font-bold text-ink">
              Try again
            </button>
          </div>
        </div>
      </div>
    )
  }
}
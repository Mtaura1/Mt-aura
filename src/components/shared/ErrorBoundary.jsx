import { Component } from 'react'
import { AlertTriangle, RotateCcw, Home } from 'lucide-react'
import { Button } from '../ui'

/**
 * Global error boundary — if any page throws while rendering, the customer
 * sees a clear, styled error screen with a retry action instead of a blank
 * white page. Errors are logged to the console for debugging.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('MT Aura page error:', error, info?.componentStack)
  }

  handleReload = () => {
    window.location.reload()
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    return (
      <div className="flex min-h-[70vh] items-center justify-center p-4">
        <div className="w-full max-w-lg rounded-3xl border border-ink-100 bg-white p-8 text-center shadow-soft">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50">
            <AlertTriangle className="h-7 w-7 text-red-500" />
          </span>
          <h2 className="mt-4 font-display text-xl font-extrabold text-ink-900">
            Something went wrong on this page
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-500">
            An unexpected error stopped this page from loading. Your data is safe — try again, and if the problem
            stays, contact mtaurastore@gmail.com.
          </p>
          <p className="mt-3 truncate rounded-lg bg-ink-50 px-3 py-2 font-mono text-[11px] text-ink-500">
            {String(error?.message || error)}
          </p>
          <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button onClick={this.handleReload}>
              <RotateCcw className="h-4 w-4" /> Reload page
            </Button>
            <Button variant="outline" onClick={() => window.location.assign('/')}>
              <Home className="h-4 w-4" /> Back to storefront
            </Button>
          </div>
        </div>
      </div>
    )
  }
}

import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { CheckCircle2, Info, AlertTriangle, XCircle, X } from 'lucide-react'
import { cn } from '../utils/format'

const ToastContext = createContext(null)

const TOAST_STYLES = {
  success: { icon: CheckCircle2, bar: 'bg-emerald-500', iconColor: 'text-emerald-500' },
  error: { icon: XCircle, bar: 'bg-red-500', iconColor: 'text-red-500' },
  warning: { icon: AlertTriangle, bar: 'bg-amber-500', iconColor: 'text-amber-500' },
  info: { icon: Info, bar: 'bg-sky-500', iconColor: 'text-sky-500' },
}

let toastId = 0

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const timers = useRef({})

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
    if (timers.current[id]) {
      clearTimeout(timers.current[id])
      delete timers.current[id]
    }
  }, [])

  const addToast = useCallback(
    (toast) => {
      const id = ++toastId
      const item = typeof toast === 'string' ? { type: 'info', message: toast } : toast
      setToasts((prev) => [...prev.slice(-4), { id, title: '', duration: 4000, ...item }])
      timers.current[id] = setTimeout(() => removeToast(id), item.duration || 4000)
      return id
    },
    [removeToast]
  )

  const toast = useMemo(
    () => ({
      success: (message, title) => addToast({ type: 'success', message, title }),
      error: (message, title) => addToast({ type: 'error', message, title, duration: 5200 }),
      warning: (message, title) => addToast({ type: 'warning', message, title }),
      info: (message, title) => addToast({ type: 'info', message, title }),
    }),
    [addToast]
  )

  const value = useMemo(() => ({ toast, addToast, removeToast }), [toast, addToast, removeToast])

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* Toast viewport */}
      <div className="pointer-events-none fixed right-4 top-4 z-[100] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5">
        {toasts.map((t) => {
          const style = TOAST_STYLES[t.type] || TOAST_STYLES.info
          const Icon = style.icon
          return (
            <div
              key={t.id}
              className="pointer-events-auto flex items-start gap-3 overflow-hidden rounded-xl border border-ink-100 bg-white p-3.5 shadow-card animate-slide-down"
              role="status"
            >
              <span className={cn('h-9 w-1 shrink-0 rounded-full', style.bar)} />
              <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', style.iconColor)} />
              <div className="min-w-0 flex-1">
                {t.title && <p className="text-sm font-bold text-ink-900">{t.title}</p>}
                <p className="break-words text-sm text-ink-600">{t.message}</p>
              </div>
              <button
                onClick={() => removeToast(t.id)}
                className="rounded-lg p-1 text-ink-400 transition-colors hover:bg-ink-100 hover:text-ink-700"
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>')
  return ctx.toast
}

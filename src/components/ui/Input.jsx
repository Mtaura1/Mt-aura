import { forwardRef } from 'react'
import { cn } from '../../utils/format'

/** Field wrapper: label + control + hint/error */
export function Field({ label, error, hint, required, children, className }) {
  return (
    <div className={cn('w-full', className)}>
      {label && (
        <label className="label-base">
          {label} {required && <span className="text-red-500">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p className="mt-1.5 text-xs font-medium text-red-600">{error}</p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-ink-400">{hint}</p>
      ) : null}
    </div>
  )
}

export const Input = forwardRef(function Input({ error, leftIcon: LeftIcon, className, ...props }, ref) {
  return (
    <div className="relative w-full">
      {LeftIcon && (
        <LeftIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
      )}
      <input
        ref={ref}
        className={cn(
          'input-base',
          LeftIcon && 'pl-10',
          error && 'border-red-300 focus:border-red-400 focus:ring-red-500/10',
          className
        )}
        {...props}
      />
    </div>
  )
})

export const Textarea = forwardRef(function Textarea({ error, rows = 4, className, ...props }, ref) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      className={cn('input-base resize-y', error && 'border-red-300 focus:border-red-400 focus:ring-red-500/10', className)}
      {...props}
    />
  )
})

export function Select({ error, options = [], placeholder, className, children, ...props }) {
  return (
    <select
      className={cn(
        'input-base cursor-pointer appearance-none bg-[url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 fill=%27none%27 viewBox=%270 0 24 24%27 stroke=%27%2364748b%27 stroke-width=%272%27%3E%3Cpath stroke-linecap=%27round%27 stroke-linejoin=%27round%27 d=%27M19 9l-7 7-7-7%27/%3E%3C/svg%3E")] bg-[position:right_0.75rem_center] bg-[length:1.1rem] bg-no-repeat pr-10',
        error && 'border-red-300 focus:border-red-400 focus:ring-red-500/10',
        className
      )}
      {...props}
    >
      {placeholder && <option value="">{placeholder}</option>}
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
      {children}
    </select>
  )
}

export function Checkbox({ label, description, className, ...props }) {
  return (
    <label className={cn('flex cursor-pointer items-start gap-2.5', className)}>
      <input
        type="checkbox"
        className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-ink-300 text-primary-600 outline-none transition-colors focus:ring-2 focus:ring-primary-500/30"
        {...props}
      />
      <span>
        <span className="block text-sm font-medium text-ink-700">{label}</span>
        {description && <span className="block text-xs text-ink-400">{description}</span>}
      </span>
    </label>
  )
}

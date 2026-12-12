import { cn } from '../../utils/format'

/** Accessible toggle switch */
export function Toggle({ checked, onChange, label, description, disabled, size = 'md' }) {
  const track = size === 'sm' ? 'h-5 w-9' : 'h-6 w-11'
  const knob = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4.5 w-4.5 h-[18px] w-[18px]'
  const translate = size === 'sm' ? 'translate-x-4' : 'translate-x-5'
  return (
    <label className={cn('flex items-center justify-between gap-3', disabled && 'opacity-60')}>
      {label && (
        <span>
          <span className="block text-sm font-semibold text-ink-700">{label}</span>
          {description && <span className="mt-0.5 block text-xs text-ink-400">{description}</span>}
        </span>
      )}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange?.(!checked)}
        className={cn(
          'relative inline-flex shrink-0 cursor-pointer items-center rounded-full transition-colors duration-200',
          track,
          checked ? 'bg-primary-600' : 'bg-ink-300'
        )}
      >
        <span
          className={cn(
            'inline-block transform rounded-full bg-white shadow transition-transform duration-200',
            knob,
            checked ? translate : 'translate-x-0.5'
          )}
        />
      </button>
    </label>
  )
}

import { formatPrice, discountPercent, cn } from '../../utils/format'

const SIZES = {
  sm: { price: 'text-sm font-bold', compare: 'text-[11px]' },
  md: { price: 'text-lg font-extrabold', compare: 'text-xs' },
  lg: { price: 'text-3xl font-extrabold', compare: 'text-sm' },
}

export function PriceTag({ price, comparePrice, size = 'md', className, currency }) {
  const s = SIZES[size] || SIZES.md
  const discount = discountPercent(price, comparePrice)
  return (
    <div className={cn('flex flex-wrap items-baseline gap-x-2 gap-y-0.5', className)}>
      <span className={cn('text-primary-600', s.price)}>{formatPrice(price, currency)}</span>
      {discount > 0 && (
        <>
          <span className={cn('text-ink-400 line-through', s.compare)}>{formatPrice(comparePrice, currency)}</span>
          <span className="rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-bold text-red-600">-{discount}%</span>
        </>
      )}
    </div>
  )
}

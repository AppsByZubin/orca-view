// Buy / Sell buttons that put an option-chain contract into the custom order.
import { toast } from 'sonner'
import { addLeg, MAX_LEGS, type Basket, type OptionType, type OrderSide } from '@/lib/basket'
import { expiryLabel } from '@/lib/format'
import { cn } from '@/lib/utils'

/** Add a contract to the custom order and say so if that started a new one. */
export function pickLeg(
  underlying: string,
  expiry: string,
  strike: number,
  option_type: OptionType,
  side: OrderSide,
) {
  const result = addLeg(underlying, expiry, { strike, option_type, side })
  if (result === 'full') toast.error(`A custom order takes at most ${MAX_LEGS} legs`)
  else if (result === 'restarted')
    toast.info(`Started a new custom order for ${underlying} ${expiryLabel(expiry)}`, {
      description: 'An order has one underlying and one expiry; the previous legs were cleared.',
    })
}

/** The side this contract already has in the order, if any. */
export function pickedSide(
  basket: Basket,
  underlying: string,
  expiry: string | undefined,
  strike: number,
  type: OptionType,
): OrderSide | undefined {
  if (basket.underlying !== underlying || basket.expiry !== expiry) return undefined
  return basket.legs.find((l) => l.strike === strike && l.option_type === type)?.side
}

export function PickButtons({
  picked,
  onPick,
  label,
  className,
}: {
  picked?: OrderSide
  onPick: (side: OrderSide) => void
  label: string // e.g. "25700 CE", for screen readers and the tooltip
  className?: string
}) {
  const btn =
    'grid size-5 place-items-center rounded text-[10px] font-bold leading-none transition-colors'
  return (
    <span className={cn('inline-flex gap-0.5', className)}>
      <button
        type="button"
        onClick={() => onPick('BUY')}
        title={`Buy ${label}`}
        aria-label={`Buy ${label}`}
        aria-pressed={picked === 'BUY'}
        className={cn(
          btn,
          picked === 'BUY'
            ? 'bg-profit text-white'
            : 'border border-profit/40 text-profit hover:bg-profit/15',
        )}
      >
        B
      </button>
      <button
        type="button"
        onClick={() => onPick('SELL')}
        title={`Sell ${label}`}
        aria-label={`Sell ${label}`}
        aria-pressed={picked === 'SELL'}
        className={cn(
          btn,
          picked === 'SELL'
            ? 'bg-loss text-white'
            : 'border border-loss/40 text-loss hover:bg-loss/15',
        )}
      >
        S
      </button>
    </span>
  )
}

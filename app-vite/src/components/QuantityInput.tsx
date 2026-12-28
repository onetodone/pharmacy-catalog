import { useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'

const stepClass =
  'flex h-full w-7 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40'

export function QuantityInput({
  value,
  onChange,
  max,
  disabled,
  className,
}: {
  value: number
  onChange: (value: number) => void
  max: number
  disabled?: boolean
  className?: string
}) {
  // Holds unfinished typing, such as an empty field, until the input loses focus.
  const [draft, setDraft] = useState<string | null>(null)

  const step = (next: number) => {
    setDraft(null)
    onChange(next)
  }

  return (
    <div
      className={cn(
        'flex h-8 shrink-0 items-center overflow-hidden rounded-md border border-input bg-background focus-within:ring-1 focus-within:ring-ring',
        disabled && 'opacity-50',
        className,
      )}
    >
      <button
        type="button"
        className={stepClass}
        aria-label="Decrease quantity"
        disabled={disabled || value <= 1}
        onClick={() => step(value - 1)}
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <input
        inputMode="numeric"
        aria-label="Quantity"
        className="h-full w-10 bg-transparent text-center text-sm outline-none"
        disabled={disabled}
        value={draft ?? value}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, '')
          setDraft(digits)
          if (Number(digits) >= 1) onChange(Math.min(Number(digits), max))
        }}
        onBlur={() => setDraft(null)}
      />
      <button
        type="button"
        className={stepClass}
        aria-label="Increase quantity"
        disabled={disabled || value >= max}
        onClick={() => step(value + 1)}
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}

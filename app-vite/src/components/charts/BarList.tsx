import type { ReactNode } from 'react'

export interface Bar {
  key: string | number
  label: ReactNode
  /** Secondary text next to the label. */
  hint?: string
  value: number
}

/** Ranked horizontal bars, scaled to the largest one, with every value printed. */
export function BarList({
  bars,
  formatValue = String,
  empty,
}: {
  bars: Bar[]
  formatValue?: (value: number) => string
  empty: string
}) {
  const max = Math.max(0, ...bars.map((b) => b.value))
  if (max === 0) return <p className="text-sm text-muted-foreground">{empty}</p>

  return (
    <ul className="space-y-3">
      {bars.map((b) => (
        <li key={b.key} className="text-sm">
          <div className="flex items-baseline gap-3">
            <span
              className="min-w-0 truncate"
              title={typeof b.label === 'string' ? b.label : undefined}
            >
              {b.label}
            </span>
            {b.hint && (
              <span className="shrink-0 text-xs text-muted-foreground">
                {b.hint}
              </span>
            )}
            <span className="ml-auto shrink-0 font-medium tabular-nums">
              {formatValue(b.value)}
            </span>
          </div>
          <div
            className="mt-1.5 h-2 rounded-r bg-primary"
            style={{
              width: `${(b.value / max) * 100}%`,
              minWidth: b.value > 0 ? 2 : 0,
            }}
          />
        </li>
      ))}
    </ul>
  )
}

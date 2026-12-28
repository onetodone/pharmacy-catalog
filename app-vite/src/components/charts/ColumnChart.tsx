import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { axisTicks } from '@/lib/stats'
import { cn } from '@/lib/utils'

export interface Column {
  key: string
  /** Short name under the axis. */
  tick: string
  /** Full name in the tooltip. */
  name: string
  value: number
  /** Secondary line of the tooltip. */
  hint?: string
}

/** Room one axis label needs, in pixels. */
const TICK_WIDTH = 56

/**
 * Single-series column chart. The column under the pointer, or the one picked
 * with the arrow keys, shows its value in a tooltip.
 */
export function ColumnChart({
  label,
  columns,
  formatValue,
  formatTick,
}: {
  label: string
  columns: Column[]
  formatValue: (value: number) => string
  formatTick: (value: number) => string
}) {
  const plot = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [active, setActive] = useState<number | null>(null)

  useEffect(() => {
    if (!plot.current) return
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    )
    observer.observe(plot.current)
    return () => observer.disconnect()
  }, [])

  const ticks = axisTicks(Math.max(...columns.map((c) => c.value)))
  const top = ticks[ticks.length - 1]
  const last = columns.length - 1
  const labelEvery = Math.max(
    1,
    Math.ceil((columns.length * TICK_WIDTH) / Math.max(width, TICK_WIDTH)),
  )
  const current = active === null ? undefined : columns[active]
  // Beside the column and towards the middle, so it neither covers the column nor leaves the plot.
  const tooltipSide =
    active === null
      ? undefined
      : active < columns.length / 2
        ? { left: `${((active + 1) / columns.length) * 100}%` }
        : { right: `${(1 - active / columns.length) * 100}%` }

  const onKeyDown = (e: KeyboardEvent) => {
    const from = active ?? last
    const target = {
      ArrowLeft: Math.max(0, from - 1),
      ArrowRight: Math.min(last, from + 1),
      Home: 0,
      End: last,
    }[e.key]
    if (target === undefined) return
    e.preventDefault()
    setActive(target)
  }

  return (
    <div className="flex gap-3 text-xs text-muted-foreground">
      <div className="relative h-56 w-12 shrink-0 tabular-nums" aria-hidden>
        {ticks.map((t) => (
          <span
            key={t}
            className="absolute right-0 translate-y-1/2 whitespace-nowrap"
            style={{ bottom: `${(t / top) * 100}%` }}
          >
            {formatTick(t)}
          </span>
        ))}
      </div>

      <div className="min-w-0 flex-1">
        <div
          ref={plot}
          role="group"
          aria-label={`${label}. Use the arrow keys to read the values.`}
          tabIndex={0}
          className="relative h-56 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4"
          onKeyDown={onKeyDown}
          onFocus={(e) => {
            if (e.currentTarget.matches(':focus-visible')) setActive(last)
          }}
          onBlur={() => setActive(null)}
          onPointerLeave={() => setActive(null)}
        >
          {ticks.map((t) => (
            <div
              key={t}
              className="absolute inset-x-0 border-t"
              style={{ bottom: `${(t / top) * 100}%` }}
            />
          ))}

          <div className="absolute inset-0 flex">
            {columns.map((c, i) => (
              <div
                key={c.key}
                className={cn(
                  'flex h-full min-w-0 flex-1 items-end justify-center px-px',
                  i === active && 'bg-muted/60',
                )}
                onPointerEnter={() => setActive(i)}
                onPointerDown={() => setActive(i)}
              >
                <div
                  className={cn(
                    'w-full max-w-6 rounded-t bg-primary transition-opacity',
                    active !== null && i !== active && 'opacity-60',
                  )}
                  style={{
                    height: `${(c.value / top) * 100}%`,
                    minHeight: c.value > 0 ? 2 : 0,
                  }}
                />
              </div>
            ))}
          </div>

          <div aria-live="polite">
            {current && (
              <div
                className="pointer-events-none absolute top-0 z-10 rounded-md border bg-popover px-3 py-2 whitespace-nowrap text-popover-foreground shadow-md"
                style={tooltipSide}
              >
                <div className="text-sm font-semibold">
                  {formatValue(current.value)}
                </div>
                <div className="text-muted-foreground">{current.name}</div>
                {current.hint && (
                  <div className="text-muted-foreground">{current.hint}</div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="mt-2 flex h-4" aria-hidden>
          {columns.map((c, i) => (
            <div key={c.key} className="flex min-w-0 flex-1 justify-center">
              {(last - i) % labelEvery === 0 && (
                <span className="whitespace-nowrap">{c.tick}</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

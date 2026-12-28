import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type { SalesStats, StatsInterval, StatsPeriod } from '@/lib/types'

export const DEFAULT_STATS_PERIOD: StatsPeriod = '12m'

export const STATS_PERIODS: { value: StatsPeriod; label: string }[] = [
  { value: '30d', label: 'Last 30 days' },
  { value: '12w', label: 'Last 12 weeks' },
  { value: '12m', label: 'Last 12 months' },
  { value: 'year', label: 'This year' },
  { value: 'all', label: 'All time' },
]

/** Sales of a period. The previous figures stay on screen while another period loads. */
export function useSalesStats(period: StatsPeriod) {
  return useQuery({
    queryKey: ['stats', 'sales', period],
    queryFn: async () =>
      (await api.get<SalesStats>('/stats/sales', { params: { period } })).data,
    placeholderData: keepPreviousData,
  })
}

const formatUtc = (value: string, options: Intl.DateTimeFormatOptions) =>
  new Date(value).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' })

/** Axis label of an interval: `4 Mar` for days and weeks, `Mar 26` for months. */
export function intervalTick(date: string, interval: StatsInterval): string {
  return interval === 'month'
    ? formatUtc(date, { month: 'short', year: '2-digit' })
    : formatUtc(date, { day: 'numeric', month: 'short' })
}

/** Full name of an interval: `4 March 2026`, `Week of 2 March 2026`, `March 2026`. */
export function intervalName(date: string, interval: StatsInterval): string {
  if (interval === 'month')
    return formatUtc(date, { month: 'long', year: 'numeric' })
  const day = formatUtc(date, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  return interval === 'week' ? `Week of ${day}` : day
}

/** Round axis values from zero to at least `max`, four steps or fewer. */
export function axisTicks(max: number): number[] {
  if (max <= 0) return [0, 1]
  const magnitude = 10 ** Math.floor(Math.log10(max / 4))
  const step =
    [1, 2, 2.5, 5, 10].map((n) => n * magnitude).find((s) => s * 4 >= max) ??
    10 * magnitude
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step)
}

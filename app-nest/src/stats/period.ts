export const PERIODS = ['30d', '12w', '12m', 'year', 'all'] as const
export type Period = (typeof PERIODS)[number]

export type Interval = 'day' | 'week' | 'month'

export interface PeriodRange {
  from: Date
  interval: Interval
}

const utc = (year: number, month: number, day: number) => new Date(Date.UTC(year, month, day))

/**
 * Start of a period and the interval its chart is split by. The start always
 * falls on an interval boundary (UTC; weeks start on Monday), so the first
 * interval is never a partial one. `all` starts in the month of the first order.
 */
export function resolvePeriod(period: Period, now: Date, firstOrderAt: Date | null): PeriodRange {
  const year = now.getUTCFullYear()
  const month = now.getUTCMonth()
  const day = now.getUTCDate()

  switch (period) {
    case '30d':
      return { from: utc(year, month, day - 29), interval: 'day' }
    case '12w': {
      const daysSinceMonday = (now.getUTCDay() + 6) % 7
      return { from: utc(year, month, day - daysSinceMonday - 11 * 7), interval: 'week' }
    }
    case '12m':
      return { from: utc(year, month - 11, 1), interval: 'month' }
    case 'year':
      return { from: utc(year, 0, 1), interval: 'month' }
    case 'all': {
      const first = firstOrderAt ?? now
      return { from: utc(first.getUTCFullYear(), first.getUTCMonth(), 1), interval: 'month' }
    }
  }
}

/** First day (`YYYY-MM-DD`) of every interval from the start of the range up to `now`. */
export function intervalStarts({ from, interval }: PeriodRange, now: Date): string[] {
  const starts: string[] = []
  const cursor = new Date(from)
  while (cursor <= now) {
    starts.push(cursor.toISOString().slice(0, 10))
    if (interval === 'month') cursor.setUTCMonth(cursor.getUTCMonth() + 1)
    else cursor.setUTCDate(cursor.getUTCDate() + (interval === 'week' ? 7 : 1))
  }
  return starts
}

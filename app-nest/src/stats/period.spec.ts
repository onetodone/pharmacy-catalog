import { intervalStarts, resolvePeriod } from './period'

describe('period', () => {
  // A Wednesday
  const now = new Date('2026-03-04T15:30:00Z')
  const starts = (period: Parameters<typeof resolvePeriod>[0], first: Date | null = null) =>
    intervalStarts(resolvePeriod(period, now, first), now)

  it('covers 30 days including today', () => {
    const days = starts('30d')
    expect(days).toHaveLength(30)
    expect(days[0]).toBe('2026-02-03')
    expect(days.at(-1)).toBe('2026-03-04')
  })

  it('covers 12 weeks starting on Mondays', () => {
    const weeks = starts('12w')
    expect(weeks).toHaveLength(12)
    expect(weeks[0]).toBe('2025-12-15')
    expect(weeks.at(-1)).toBe('2026-03-02')
    expect(weeks.every((d) => new Date(d).getUTCDay() === 1)).toBe(true)
  })

  it('keeps a Sunday in the week that started six days earlier', () => {
    const sunday = new Date('2026-03-08T23:59:59Z')
    expect(intervalStarts(resolvePeriod('12w', sunday, null), sunday).at(-1)).toBe('2026-03-02')
  })

  it('covers 12 calendar months including the current one', () => {
    const months = starts('12m')
    expect(months).toHaveLength(12)
    expect(months[0]).toBe('2025-04-01')
    expect(months.at(-1)).toBe('2026-03-01')
  })

  it('starts the current year in January', () => {
    expect(starts('year')).toEqual(['2026-01-01', '2026-02-01', '2026-03-01'])
  })

  it('starts "all" in the month of the first order', () => {
    expect(starts('all', new Date('2025-12-31T23:00:00Z'))).toEqual([
      '2025-12-01',
      '2026-01-01',
      '2026-02-01',
      '2026-03-01',
    ])
  })

  it('returns the current month for "all" without orders', () => {
    expect(starts('all')).toEqual(['2026-03-01'])
  })
})

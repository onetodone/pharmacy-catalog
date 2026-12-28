import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i)

/** At most seven slots, so the control keeps its width while paging. */
function pageSlots(page: number, pageCount: number): (number | null)[] {
  if (pageCount <= 7) return range(1, pageCount)
  if (page <= 4) return [...range(1, 5), null, pageCount]
  if (page >= pageCount - 3) {
    return [1, null, ...range(pageCount - 4, pageCount)]
  }
  return [1, null, ...range(page - 1, page + 1), null, pageCount]
}

export function PageNav({
  page,
  pageCount,
  onPage,
  className,
}: {
  page: number
  pageCount: number
  onPage: (page: number) => void
  className?: string
}) {
  const slot = 'h-8 w-auto min-w-7 px-1.5 text-sm sm:min-w-8'
  return (
    <nav
      aria-label="Pagination"
      className={cn('flex items-center gap-0.5 sm:gap-1', className)}
    >
      <Button
        variant="outline"
        size="icon"
        className={slot}
        aria-label="Previous page"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      >
        <ChevronLeft />
      </Button>
      {pageSlots(page, pageCount).map((n, i) =>
        n === null ? (
          <span
            key={`gap-${i}`}
            className="min-w-7 text-center text-sm text-muted-foreground sm:min-w-8"
          >
            …
          </span>
        ) : (
          <Button
            key={n}
            variant={n === page ? 'default' : 'ghost'}
            size="icon"
            className={slot}
            aria-label={`Page ${n}`}
            aria-current={n === page ? 'page' : undefined}
            onClick={() => onPage(n)}
          >
            {n}
          </Button>
        ),
      )}
      <Button
        variant="outline"
        size="icon"
        className={slot}
        aria-label="Next page"
        disabled={page >= pageCount}
        onClick={() => onPage(page + 1)}
      >
        <ChevronRight />
      </Button>
    </nav>
  )
}

export function PageSizeSelect({
  value,
  options,
  onChange,
}: {
  value: number
  options: readonly number[]
  onChange: (value: number) => void
}) {
  return (
    <Select value={String(value)} onValueChange={(v) => onChange(Number(v))}>
      <SelectTrigger className="h-8 w-[4.5rem]" aria-label="Items per page">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((n) => (
          <SelectItem key={n} value={String(n)}>
            {n}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function Pagination({
  page,
  pageCount,
  total,
  onPage,
}: {
  page: number
  pageCount: number
  total: number
  onPage: (page: number) => void
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 pt-4 text-sm text-muted-foreground">
      <span>
        {total.toLocaleString('en-US')} result{total === 1 ? '' : 's'}
      </span>
      <PageNav page={page} pageCount={pageCount} onPage={onPage} />
    </div>
  )
}

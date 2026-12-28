import { useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/context/auth'
import { money } from '@/lib/format'
import { ORDER_STATUSES } from '@/lib/orders'
import { usePayoutSummary } from '@/lib/payouts'
import {
  DEFAULT_STATS_PERIOD,
  intervalName,
  intervalTick,
  STATS_PERIODS,
  useSalesStats,
} from '@/lib/stats'
import type { SalesByParty, SalesStats } from '@/lib/types'
import { cn } from '@/lib/utils'
import { PageHeader } from '@/components/PageHeader'
import { OrderStatusBadge } from '@/components/badges'
import { BarList } from '@/components/charts/BarList'
import { ColumnChart } from '@/components/charts/ColumnChart'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

const NO_SALES = 'No sales in this period.'

const count = (n: number, noun: string) =>
  `${n.toLocaleString('en-US')} ${noun}${n === 1 ? '' : 's'}`

const compact = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
})
const axisMoney = (n: number) =>
  `$ ${n >= 10_000 ? compact.format(n) : n.toLocaleString('en-US')}`

function Section({
  title,
  action,
  children,
}: {
  title: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">{title}</CardTitle>
        {action}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

function Tiles({ items }: { items: { label: string; value: string }[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {items.map(({ label, value }) => (
        <Card key={label}>
          <CardContent className="p-5">
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className="mt-1 truncate text-2xl font-semibold">{value}</div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

function SalesOverTime({ timeline, interval }: SalesStats) {
  const [asTable, setAsTable] = useState(false)

  return (
    <Section
      title={`Sales by ${interval}`}
      action={
        <Button
          variant="ghost"
          size="sm"
          className="-my-2"
          onClick={() => setAsTable(!asTable)}
        >
          {asTable ? 'Show chart' : 'Show table'}
        </Button>
      }
    >
      {asTable ? (
        <div className="max-h-80 overflow-y-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="capitalize">{interval}</TableHead>
                <TableHead className="text-right">Paid orders</TableHead>
                <TableHead className="text-right">Sales</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {timeline.map((p) => (
                <TableRow key={p.date}>
                  <TableCell>{intervalName(p.date, interval)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {p.orders}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {money(p.sales)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <ColumnChart
          label={`Sales by ${interval}`}
          columns={timeline.map((p) => ({
            key: p.date,
            tick: intervalTick(p.date, interval),
            name: intervalName(p.date, interval),
            value: p.sales,
            hint: count(p.orders, 'paid order'),
          }))}
          formatValue={money}
          formatTick={axisMoney}
        />
      )}
    </Section>
  )
}

function PartySales({ title, rows }: { title: string; rows: SalesByParty[] }) {
  return (
    <Section title={title}>
      <BarList
        bars={rows.map((r) => ({
          key: r.id,
          label: r.name,
          hint: count(r.orders, 'order'),
          value: r.sales,
        }))}
        formatValue={money}
        empty={NO_SALES}
      />
    </Section>
  )
}

/** Payout balance as of today; the period filter does not apply to it. */
function PayoutBalance({ isAdmin }: { isAdmin: boolean }) {
  const { data } = usePayoutSummary()
  const sum = (key: 'dueTotal' | 'paidTotal') =>
    data?.reduce((total, row) => total + Number(row[key]), 0)
  const totals = [
    {
      label: isAdmin ? 'Due to suppliers' : 'Due to you',
      value: sum('dueTotal'),
    },
    {
      label: isAdmin ? 'Paid to suppliers' : 'Paid to you',
      value: sum('paidTotal'),
    },
  ]

  return (
    <Section
      title="Payouts, all time"
      action={
        <Button asChild variant="ghost" size="sm" className="-my-2">
          <Link to="/admin/payouts">View payouts</Link>
        </Button>
      }
    >
      <dl className="grid gap-4 sm:grid-cols-2">
        {totals.map(({ label, value }) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold">
              {value === undefined ? (
                <Skeleton className="h-8 w-32" />
              ) : (
                money(value)
              )}
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  )
}

export function StatisticsPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const [params, setParams] = useSearchParams()
  const period =
    STATS_PERIODS.find((p) => p.value === params.get('period'))?.value ??
    DEFAULT_STATS_PERIOD
  const { data, isError, isPlaceholderData, refetch } = useSalesStats(period)

  return (
    <div>
      <PageHeader
        title="Statistics"
        description={
          isAdmin
            ? 'Paid orders of all suppliers, without cancelled ones.'
            : 'Paid orders for your products, without cancelled ones.'
        }
      />

      <Select
        value={period}
        onValueChange={(value) =>
          setParams(value === DEFAULT_STATS_PERIOD ? {} : { period: value })
        }
      >
        <SelectTrigger className="h-8 w-44 bg-background" aria-label="Period">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {STATS_PERIODS.map((p) => (
            <SelectItem key={p.value} value={p.value}>
              {p.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {isError && !data && (
        <div className="mt-6 flex items-center gap-3 text-sm">
          Could not load the statistics.
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Try again
          </Button>
        </div>
      )}

      {!data && !isError && (
        <div className="mt-6 space-y-6">
          <Skeleton className="h-24" />
          <Skeleton className="h-80" />
        </div>
      )}

      {data && (
        <div
          className={cn(
            'mt-6 space-y-6 transition-opacity',
            isPlaceholderData && 'opacity-60',
          )}
          aria-busy={isPlaceholderData}
        >
          <Tiles
            items={[
              { label: 'Sales', value: money(data.totals.sales) },
              {
                label: 'Paid orders',
                value: data.totals.orders.toLocaleString('en-US'),
              },
              {
                label: 'Units sold',
                value: data.totals.units.toLocaleString('en-US'),
              },
              {
                label: 'Average order',
                value: money(data.totals.averageOrder),
              },
            ]}
          />

          <SalesOverTime {...data} />

          <div className="grid items-start gap-6 lg:grid-cols-2">
            <div className="min-w-0 space-y-6">
              {data.suppliers && (
                <PartySales title="Sales by supplier" rows={data.suppliers} />
              )}
              <Section title="Top products">
                <BarList
                  bars={data.topProducts.map((p) => ({
                    key: p.id,
                    label: p.name,
                    hint: count(p.units, 'unit'),
                    value: p.sales,
                  }))}
                  formatValue={money}
                  empty={NO_SALES}
                />
              </Section>
              <PayoutBalance isAdmin={isAdmin} />
            </div>
            <div className="min-w-0 space-y-6">
              <Section title="Sales by category">
                <BarList
                  bars={data.categories.map((c) => ({
                    key: c.id,
                    label: c.name,
                    hint: `${((c.sales / data.totals.sales) * 100).toFixed(0)}%`,
                    value: c.sales,
                  }))}
                  formatValue={money}
                  empty={NO_SALES}
                />
              </Section>
              {data.topCustomers && (
                <PartySales title="Top customers" rows={data.topCustomers} />
              )}
              <Section title="All orders by status">
                <BarList
                  bars={ORDER_STATUSES.map((status) => ({
                    key: status,
                    label: <OrderStatusBadge status={status} />,
                    value: data.ordersByStatus[status],
                  }))}
                  empty="No orders in this period."
                />
              </Section>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

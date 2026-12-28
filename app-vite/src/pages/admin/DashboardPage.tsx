import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, DollarSign, Package, ShoppingBag } from 'lucide-react'
import { api } from '@/lib/api'
import { date, money } from '@/lib/format'
import { ORDER_STATUSES } from '@/lib/orders'
import { useAuth } from '@/context/auth'
import type { StatsOverview } from '@/lib/types'
import { PageHeader } from '@/components/PageHeader'
import { OrderStatusBadge, PaymentStatusBadge } from '@/components/badges'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

export function DashboardPage() {
  const { user } = useAuth()
  const { data, isPending } = useQuery({
    queryKey: ['stats', 'overview'],
    queryFn: async () => (await api.get<StatsOverview>('/stats/overview')).data,
  })

  if (isPending || !data) {
    return (
      <div>
        <PageHeader title="Dashboard" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      </div>
    )
  }

  const stats = [
    {
      label: 'Products',
      value: data.productCount,
      icon: Package,
      to: '/admin/products',
    },
    {
      label: 'Orders',
      value: data.orderCount,
      icon: ShoppingBag,
      to: '/admin/orders',
    },
    {
      label: 'Low stock (≤5)',
      value: data.lowStock,
      icon: AlertTriangle,
      to: '/admin/products?stock=low',
    },
    {
      label: 'Paid revenue',
      value: money(data.paidRevenue),
      icon: DollarSign,
      to: '/admin/orders?payment=PAID',
    },
  ]

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description={
          user?.role === 'SUPPLIER'
            ? 'Your products and incoming orders.'
            : 'Platform overview.'
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <Link key={s.label} to={s.to} className="rounded-xl">
            <Card className="h-full transition-colors hover:border-primary/50">
              <CardContent className="flex items-center gap-4 p-5">
                <div className="rounded-lg bg-primary/10 p-2">
                  <s.icon className="h-5 w-5 text-primary" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-2xl font-semibold">
                    {s.value}
                  </div>
                  <div className="text-xs text-muted-foreground">{s.label}</div>
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Orders by status</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 px-4">
            {ORDER_STATUSES.map((status) => {
              const count = data.ordersByStatus[status]
              return (
                <Link
                  key={status}
                  to={`/admin/orders?status=${status}`}
                  className="flex items-center gap-4 rounded-md px-2 py-1.5 text-sm hover:bg-muted"
                >
                  <span className="w-24 shrink-0">
                    <OrderStatusBadge status={status} />
                  </span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
                    <span
                      className="block h-full rounded-full bg-primary"
                      style={{
                        width: `${(count / Math.max(1, data.orderCount)) * 100}%`,
                      }}
                    />
                  </span>
                  <span className="w-10 text-right font-medium">{count}</span>
                </Link>
              )
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recent orders</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 px-4">
            {data.recentOrders.length === 0 && (
              <p className="text-sm text-muted-foreground">No orders yet.</p>
            )}
            {data.recentOrders.map((o) => (
              <Link
                key={o.id}
                to={`/admin/orders?q=${o.code}`}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-2 py-1.5 text-sm hover:bg-muted"
              >
                <div className="min-w-40 flex-1">
                  <div className="font-medium">{o.code}</div>
                  <div
                    className="truncate text-xs text-muted-foreground"
                    title={o.customer.name}
                  >
                    {date(o.createdAt)} · {o.customer.name}
                  </div>
                </div>
                <span className="w-20">
                  <PaymentStatusBadge status={o.paymentStatus} />
                </span>
                <span className="w-24">
                  <OrderStatusBadge status={o.status} />
                </span>
                <span className="w-24 text-right font-medium">
                  {money(o.totalPrice)}
                </span>
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>

      {data.latestPosts.length > 0 && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="text-base">Latest news</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.latestPosts.map((p) => (
              <div key={p.id}>
                <div className="font-medium">{p.title}</div>
                <div className="text-sm text-muted-foreground">
                  {p.content.length > 160
                    ? `${p.content.slice(0, 160)}…`
                    : p.content}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  )
}

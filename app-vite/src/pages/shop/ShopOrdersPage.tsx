import { Fragment, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ChevronDown, ChevronRight, CreditCard, RotateCcw } from 'lucide-react'
import { api } from '@/lib/api'
import { dateTime, money } from '@/lib/format'
import { useListParams } from '@/lib/list-params'
import { ORDER_STATUSES, PAYMENT_STATUSES, isPayable } from '@/lib/orders'
import { hasInvoice } from '@/lib/invoices'
import type { Paginated, Purchase } from '@/lib/types'
import { FilterSelect } from '@/components/FilterSelect'
import { PageHeader } from '@/components/PageHeader'
import { PageNav, PageSizeSelect } from '@/components/Pagination'
import { PayOrderDialog } from '@/components/PayOrderDialog'
import { SearchInput } from '@/components/SearchInput'
import { InvoiceButton } from '@/components/InvoiceButton'
import { ShipmentActions } from '@/components/ShipmentActions'
import { ShipmentList } from '@/components/ShipmentList'
import { OrderStatusBadge, PaymentStatusBadge } from '@/components/badges'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

const PAGE_SIZES = [10, 25, 50] as const

const toOptions = (values: string[]) =>
  values.map((v) => ({ value: v, label: v }))

export function ShopOrdersPage() {
  const { params, page, pageSize, update, setPage, setPageSize } =
    useListParams(PAGE_SIZES, 10)
  const [paying, setPaying] = useState<Purchase | null>(null)
  const [open, setOpen] = useState<number | null>(null)

  const search = params.get('q') ?? ''
  const status = ORDER_STATUSES.find((s) => s === params.get('status'))
  const paymentStatus = PAYMENT_STATUSES.find(
    (s) => s === params.get('payment'),
  )
  const filtered = !!(search || status || paymentStatus)

  const query = {
    page,
    pageSize,
    search: search || undefined,
    status,
    paymentStatus,
  }

  const { data, isPending } = useQuery({
    queryKey: ['purchases', query],
    queryFn: async () =>
      (
        await api.get<Paginated<Purchase>>('/purchases', {
          params: query,
        })
      ).data,
    placeholderData: keepPreviousData,
  })

  return (
    <div>
      <PageHeader
        title="My Orders"
        description="Track your orders, pay for them and confirm deliveries."
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput
          className="w-full sm:w-56"
          placeholder="Search by order number"
          value={search}
          onChange={(q) => update({ q }, { replace: true })}
        />
        <FilterSelect
          label="Payment"
          allLabel="Payment: all"
          value={paymentStatus}
          options={toOptions(PAYMENT_STATUSES)}
          onChange={(v) => update({ payment: v })}
        />
        <FilterSelect
          label="Status"
          allLabel="Status: all"
          value={status}
          options={toOptions(ORDER_STATUSES)}
          onChange={(v) => update({ status: v })}
        />
        {filtered && (
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              update({ q: undefined, payment: undefined, status: undefined })
            }
          >
            <RotateCcw /> Reset
          </Button>
        )}
        <div className="ml-auto">
          <PageSizeSelect
            value={pageSize}
            options={PAGE_SIZES}
            onChange={setPageSize}
          />
        </div>
      </div>
      <Card>
        <CardContent className="p-0">
          <Table className="min-w-[56rem] table-fixed">
            <TableHeader>
              <TableRow>
                <TableHead className="w-11" />
                <TableHead>Order</TableHead>
                <TableHead className="w-44">Date</TableHead>
                <TableHead className="w-32">Payment</TableHead>
                <TableHead className="w-36">Status</TableHead>
                <TableHead className="w-36 text-right">Total</TableHead>
                <TableHead className="w-64 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isPending &&
                Array.from({ length: 4 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={7}>
                      <Skeleton className="h-6 w-full" />
                    </TableCell>
                  </TableRow>
                ))}
              {data?.data.map((order) => {
                const { shipments } = order
                const cancelled = order.status === 'CANCELLED'
                return (
                  <Fragment key={order.id}>
                    <TableRow>
                      <TableCell>
                        <button
                          aria-label={`Shipments of order ${order.code}`}
                          aria-expanded={open === order.id}
                          onClick={() =>
                            setOpen(open === order.id ? null : order.id)
                          }
                        >
                          {open === order.id ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </button>
                      </TableCell>
                      <TableCell className="font-medium">
                        {order.code}
                        {shipments.length > 1 && (
                          <div className="text-xs font-normal text-muted-foreground">
                            {shipments.length} shipments
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {dateTime(order.createdAt)}
                      </TableCell>
                      <TableCell>
                        <PaymentStatusBadge status={order.paymentStatus} />
                      </TableCell>
                      <TableCell>
                        <OrderStatusBadge status={order.status} />
                      </TableCell>
                      <TableCell className="text-right font-medium">
                        {money(
                          cancelled ? order.orderedTotal : order.totalPrice,
                        )}
                        {Number(order.refundedTotal) > 0 && (
                          <div className="text-xs font-normal text-muted-foreground">
                            {money(order.refundedTotal)} refunded
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          {hasInvoice(order) && (
                            <InvoiceButton purchase={order} />
                          )}
                          {isPayable(order) && (
                            <Button size="sm" onClick={() => setPaying(order)}>
                              <CreditCard /> Pay now
                            </Button>
                          )}
                          {shipments.length === 1 ? (
                            <ShipmentActions
                              shipment={shipments[0]}
                              paymentStatus={order.paymentStatus}
                            />
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setOpen(open === order.id ? null : order.id)
                              }
                            >
                              {open === order.id ? 'Hide' : 'Shipments'}
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                    {open === order.id && (
                      <TableRow>
                        <TableCell colSpan={7} className="p-0">
                          <ShipmentList purchase={order} />
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                )
              })}
              {data && data.data.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={7}
                    className="py-12 text-center text-muted-foreground"
                  >
                    {filtered
                      ? 'No orders match your filters.'
                      : 'You have no orders yet.'}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      {data && (
        <div className="flex flex-wrap items-center justify-between gap-4 pt-4 text-sm text-muted-foreground">
          <span>
            {data.total} order{data.total === 1 ? '' : 's'}
          </span>
          <PageNav page={page} pageCount={data.pageCount} onPage={setPage} />
        </div>
      )}
      {paying && (
        <PayOrderDialog order={paying} onClose={() => setPaying(null)} />
      )}
    </div>
  )
}

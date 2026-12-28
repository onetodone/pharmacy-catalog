import { Fragment, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ChevronDown, ChevronRight, RotateCcw, Trash2 } from 'lucide-react'
import { api } from '@/lib/api'
import { dateTime, money } from '@/lib/format'
import { useListParams } from '@/lib/list-params'
import { useAuth } from '@/context/auth'
import { useConfirm } from '@/context/confirm'
import {
  allowedNextStatuses,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  useDeleteOrder,
  useUpdateOrderStatus,
  useUpdatePaymentStatus,
} from '@/lib/orders'
import type { Order, Paginated } from '@/lib/types'
import { FilterSelect } from '@/components/FilterSelect'
import { PageHeader } from '@/components/PageHeader'
import { PageSizeSelect, Pagination } from '@/components/Pagination'
import { SearchInput } from '@/components/SearchInput'
import { StatusSelect } from '@/components/StatusSelect'
import { InvoiceButton } from '@/components/InvoiceButton'
import { OrderItems } from '@/components/OrderItems'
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

export function AdminOrdersPage() {
  const { user } = useAuth()
  const confirm = useConfirm()
  const isAdmin = user?.role === 'ADMIN'
  const { params, page, pageSize, update, setPage, setPageSize } =
    useListParams(PAGE_SIZES, 10)
  const [open, setOpen] = useState<number | null>(null)

  const updateStatus = useUpdateOrderStatus()
  const updatePayment = useUpdatePaymentStatus()
  const deleteOrder = useDeleteOrder()

  const search = params.get('q') ?? ''
  const status = ORDER_STATUSES.find((s) => s === params.get('status'))
  const paymentStatus = PAYMENT_STATUSES.find(
    (s) => s === params.get('payment'),
  )
  const filtered = !!(search || status || paymentStatus)
  const columns = isAdmin ? 8 : 7

  const query = {
    page,
    pageSize,
    search: search || undefined,
    status,
    paymentStatus,
  }
  const { data, isPending } = useQuery({
    queryKey: ['orders', 'admin', query],
    queryFn: async () =>
      (await api.get<Paginated<Order>>('/orders', { params: query })).data,
    placeholderData: keepPreviousData,
  })

  return (
    <div>
      <PageHeader
        title="Orders"
        description={
          isAdmin
            ? 'All orders across suppliers.'
            : 'Orders placed against you.'
        }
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
          <Table className="min-w-[60rem] table-fixed">
            <TableHeader>
              <TableRow>
                <TableHead className="w-11" />
                <TableHead className="w-28">Order</TableHead>
                <TableHead>
                  {isAdmin ? 'Customer / Supplier' : 'Customer'}
                </TableHead>
                <TableHead className="w-40">Date</TableHead>
                <TableHead className="w-36">Payment</TableHead>
                <TableHead className="w-40">Status</TableHead>
                <TableHead className="w-28 text-right">Total</TableHead>
                {isAdmin && <TableHead className="w-24" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {isPending &&
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={columns}>
                      <Skeleton className="h-6 w-full" />
                    </TableCell>
                  </TableRow>
                ))}
              {data?.data.map((order, i, rows) => {
                // The payment covers the whole purchase, so only its first row edits it.
                const continued =
                  !!order.purchase &&
                  rows[i - 1]?.purchase?.id === order.purchase.id
                const next = allowedNextStatuses(user!.role, order.status)
                return (
                  <Fragment key={order.id}>
                    <TableRow>
                      <TableCell>
                        <button
                          aria-label={`Items of order ${order.code}`}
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
                        {order.purchase?.code ?? order.code}
                        {order.purchase && (
                          <div className="text-xs font-normal text-muted-foreground">
                            {order.code}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-sm">
                        <div className="truncate" title={order.customer.name}>
                          {order.customer.name}
                        </div>
                        {isAdmin && (
                          <div
                            className="truncate text-xs text-muted-foreground"
                            title={order.supplier.name}
                          >
                            {order.supplier.name}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {dateTime(order.createdAt)}
                      </TableCell>
                      <TableCell>
                        {isAdmin && !continued ? (
                          <StatusSelect
                            label={`Payment status of order ${order.purchase?.code}`}
                            value={order.paymentStatus}
                            options={PAYMENT_STATUSES}
                            renderBadge={(s) => (
                              <PaymentStatusBadge status={s} />
                            )}
                            disabled={updatePayment.isPending}
                            onChange={(paymentStatus) =>
                              updatePayment.mutate({
                                id: order.id,
                                paymentStatus,
                              })
                            }
                          />
                        ) : (
                          <div className="px-[7px]">
                            <PaymentStatusBadge status={order.paymentStatus} />
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        {next.length > 0 ? (
                          <StatusSelect
                            label={`Status of order ${order.code}`}
                            value={order.status}
                            options={ORDER_STATUSES.filter(
                              (s) => s === order.status || next.includes(s),
                            )}
                            renderBadge={(s) => <OrderStatusBadge status={s} />}
                            disabled={updateStatus.isPending}
                            onChange={(status) =>
                              updateStatus.mutate({ id: order.id, status })
                            }
                          />
                        ) : (
                          <div className="px-[7px]">
                            <OrderStatusBadge status={order.status} />
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-medium">
                        {money(order.totalPrice)}
                      </TableCell>
                      {isAdmin && (
                        <TableCell className="text-right whitespace-nowrap">
                          {order.purchase && !continued && (
                            <InvoiceButton purchase={order.purchase} />
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Delete order ${order.code}`}
                            onClick={async () => {
                              if (
                                await confirm({
                                  title: `Delete order ${order.code}?`,
                                  description:
                                    'This permanently removes the order and its items.',
                                  confirmText: 'Delete',
                                  destructive: true,
                                })
                              )
                                deleteOrder.mutate(order.id)
                            }}
                          >
                            <Trash2 className="text-destructive" />
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                    {open === order.id && (
                      <TableRow>
                        <TableCell colSpan={columns} className="p-0">
                          <OrderItems items={order.items} note={order.note} />
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                )
              })}
              {data && data.data.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={columns}
                    className="py-12 text-center text-muted-foreground"
                  >
                    {filtered
                      ? 'No orders match your filters.'
                      : 'No orders yet.'}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      {data && (
        <Pagination
          page={page}
          pageCount={data.pageCount}
          total={data.total}
          onPage={setPage}
        />
      )}
    </div>
  )
}

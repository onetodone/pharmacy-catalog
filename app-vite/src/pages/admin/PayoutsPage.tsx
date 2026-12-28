import { RotateCcw } from 'lucide-react'
import { useAuth } from '@/context/auth'
import { useConfirm } from '@/context/confirm'
import { dateTime, money } from '@/lib/format'
import { useListParams } from '@/lib/list-params'
import {
  PAYOUT_STATUSES,
  usePayoutActions,
  usePayouts,
  usePayoutSummary,
} from '@/lib/payouts'
import { useSuppliers } from '@/lib/queries'
import type { Payout } from '@/lib/types'
import { FilterSelect } from '@/components/FilterSelect'
import { PageHeader } from '@/components/PageHeader'
import { PageSizeSelect, Pagination } from '@/components/Pagination'
import { SearchInput } from '@/components/SearchInput'
import { SupplierPayouts } from '@/components/SupplierPayouts'
import { OrderStatusBadge, PayoutStatusBadge } from '@/components/badges'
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

function OwnTotals() {
  const { data } = usePayoutSummary()
  const own = data?.[0]
  const totals = [
    { label: 'Due to you', value: own?.dueTotal },
    { label: 'Paid to you', value: own?.paidTotal },
  ]
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {totals.map(({ label, value }) => (
        <Card key={label}>
          <CardContent className="p-5">
            {value === undefined ? (
              <Skeleton className="h-8 w-32" />
            ) : (
              <div className="text-2xl font-semibold">{money(value)}</div>
            )}
            <div className="text-xs text-muted-foreground">{label}</div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

export function PayoutsPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const confirm = useConfirm()
  const suppliers = useSuppliers(isAdmin)
  const { payOrder, undoOrder } = usePayoutActions()
  const busy = payOrder.isPending || undoOrder.isPending
  const { params, page, pageSize, update, setPage, setPageSize } =
    useListParams(PAGE_SIZES, 10)

  const search = params.get('q') ?? ''
  const status = PAYOUT_STATUSES.find((s) => s === params.get('status'))
  const supplierId = (isAdmin && params.get('supplier')) || undefined
  const filtered = !!(search || status || supplierId)
  const columns = isAdmin ? 7 : 6

  const { data, isPending } = usePayouts({
    page,
    pageSize,
    search: search || undefined,
    status,
    supplierId,
  })

  const undo = async (payout: Payout) => {
    const confirmed = await confirm({
      title: `Undo the payout for order ${payout.orderCode}?`,
      description: `${money(payout.amount)} will be due to the supplier again.`,
      confirmText: 'Undo payout',
      destructive: true,
    })
    if (confirmed) undoOrder.mutate(payout.orderId)
  }

  return (
    <div>
      <PageHeader
        title="Payouts"
        description={
          isAdmin
            ? 'What the company owes suppliers for orders customers have paid.'
            : 'What the company owes you for orders customers have paid.'
        }
      />

      {isAdmin ? <SupplierPayouts /> : <OwnTotals />}

      <div className="mt-6 mb-4 flex flex-wrap items-center gap-2">
        <SearchInput
          className="w-full sm:w-56"
          placeholder="Search by order number"
          value={search}
          onChange={(q) => update({ q }, { replace: true })}
        />
        <FilterSelect
          label="Payout"
          allLabel="Payout: all"
          value={status}
          options={PAYOUT_STATUSES.map((s) => ({ value: s, label: s }))}
          onChange={(v) => update({ status: v })}
        />
        {isAdmin && (
          <FilterSelect
            className="w-44"
            label="Supplier"
            allLabel="All suppliers"
            value={supplierId}
            options={(suppliers.data ?? []).map((s) => ({
              value: String(s.id),
              label: s.name,
            }))}
            onChange={(v) => update({ supplier: v })}
          />
        )}
        {filtered && (
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              update({ q: undefined, status: undefined, supplier: undefined })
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
                <TableHead className={isAdmin ? 'w-32' : undefined}>
                  Order
                </TableHead>
                {isAdmin && <TableHead>Supplier</TableHead>}
                <TableHead className="w-36">Order status</TableHead>
                <TableHead className="w-28">Payout</TableHead>
                <TableHead className="w-44">Paid out</TableHead>
                <TableHead className="w-36 text-right">Amount</TableHead>
                {isAdmin ? (
                  <TableHead className="w-28" />
                ) : (
                  <TableHead className="w-44 text-right">Ordered</TableHead>
                )}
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
              {data?.data.map((payout) => (
                <TableRow key={payout.orderId}>
                  <TableCell className="font-medium">
                    {payout.purchase?.code ?? payout.orderCode}
                    {payout.purchase && (
                      <div className="text-xs font-normal text-muted-foreground">
                        {payout.orderCode}
                      </div>
                    )}
                  </TableCell>
                  {isAdmin && (
                    <TableCell
                      className="truncate"
                      title={payout.supplier?.name}
                    >
                      {payout.supplier?.name}
                    </TableCell>
                  )}
                  <TableCell>
                    <OrderStatusBadge status={payout.orderStatus} />
                  </TableCell>
                  <TableCell>
                    <PayoutStatusBadge status={payout.status} />
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {payout.paidOutAt ? dateTime(payout.paidOutAt) : '—'}
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    {money(payout.amount)}
                  </TableCell>
                  <TableCell className="text-right text-sm text-muted-foreground">
                    {!isAdmin ? (
                      dateTime(payout.orderedAt)
                    ) : payout.status === 'DUE' ? (
                      <Button
                        size="sm"
                        variant="outline"
                        aria-label={`Pay for order ${payout.orderCode}`}
                        disabled={busy}
                        onClick={() => payOrder.mutate(payout.orderId)}
                      >
                        Pay
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Undo the payout for order ${payout.orderCode}`}
                        disabled={busy}
                        onClick={() => undo(payout)}
                      >
                        Undo
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {data && data.data.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={columns}
                    className="py-12 text-center text-muted-foreground"
                  >
                    {filtered
                      ? 'No payouts match your filters.'
                      : 'No payouts yet. They appear once a customer pays.'}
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

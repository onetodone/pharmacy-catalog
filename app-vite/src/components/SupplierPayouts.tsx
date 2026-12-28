import { useConfirm } from '@/context/confirm'
import { money } from '@/lib/format'
import { usePayoutActions, usePayoutSummary } from '@/lib/payouts'
import type { PayoutSummary } from '@/lib/types'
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

/** Admin overview: what each supplier is owed, with one payout for all of it. */
export function SupplierPayouts() {
  const { data, isPending } = usePayoutSummary()
  const { paySupplier } = usePayoutActions()
  const confirm = useConfirm()

  const pay = async (row: PayoutSummary) => {
    const confirmed = await confirm({
      title: `Pay ${money(row.dueTotal)} to ${row.supplier.name}?`,
      description: `Records a payout for ${row.dueOrders} order${row.dueOrders === 1 ? '' : 's'}. This is a demo: no money is transferred.`,
      confirmText: 'Record payout',
    })
    if (confirmed) paySupplier.mutate(row)
  }

  return (
    <Card>
      <CardContent className="p-0">
        <Table className="min-w-[44rem] table-fixed">
          <TableHeader>
            <TableRow>
              <TableHead>Supplier</TableHead>
              <TableHead className="w-32 text-right">Orders due</TableHead>
              <TableHead className="w-36 text-right">Due</TableHead>
              <TableHead className="w-36 text-right">Paid out</TableHead>
              <TableHead className="w-32" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {isPending && (
              <TableRow>
                <TableCell colSpan={5}>
                  <Skeleton className="h-6 w-full" />
                </TableCell>
              </TableRow>
            )}
            {data?.map((row) => (
              <TableRow key={row.supplier.id}>
                <TableCell className="truncate font-medium">
                  {row.supplier.name}
                </TableCell>
                <TableCell className="text-right">{row.dueOrders}</TableCell>
                <TableCell className="text-right font-medium">
                  {money(row.dueTotal)}
                </TableCell>
                <TableCell className="text-right text-muted-foreground">
                  {money(row.paidTotal)}
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    size="sm"
                    aria-label={`Pay all due to ${row.supplier.name}`}
                    disabled={!row.dueOrders || paySupplier.isPending}
                    onClick={() => pay(row)}
                  >
                    Pay all due
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}

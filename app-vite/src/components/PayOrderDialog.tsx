import { CreditCard } from 'lucide-react'
import { money } from '@/lib/format'
import { usePayOrder } from '@/lib/orders'
import type { CustomerOrder } from '@/lib/types'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

export function PayOrderDialog({
  order,
  onClose,
}: {
  order: CustomerOrder
  onClose: () => void
}) {
  const pay = usePayOrder()

  return (
    <Dialog open onOpenChange={(open) => !open && !pay.isPending && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Pay for order {order.code}</DialogTitle>
          <DialogDescription>
            Demo payment. No card details are needed and no money is charged.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center justify-between rounded-md border bg-muted/40 p-4">
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <CreditCard className="h-4 w-4" /> Amount due
          </span>
          <span className="text-xl font-semibold">
            {money(order.totalPrice)}
          </span>
        </div>
        <DialogFooter className="gap-2 sm:space-x-0">
          <Button variant="outline" disabled={pay.isPending} onClick={onClose}>
            Not now
          </Button>
          <Button
            disabled={pay.isPending}
            onClick={() => pay.mutate(order.id, { onSettled: onClose })}
          >
            {pay.isPending ? 'Processing…' : `Pay ${money(order.totalPrice)}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

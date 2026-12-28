import { useConfirm } from '@/context/confirm'
import { allowedNextStatuses, useUpdateOrderStatus } from '@/lib/orders'
import type { PaymentStatus, Shipment } from '@/lib/types'
import { Button } from '@/components/ui/button'

export function ShipmentActions({
  shipment,
  paymentStatus,
}: {
  shipment: Shipment
  paymentStatus: PaymentStatus
}) {
  const confirm = useConfirm()
  const updateStatus = useUpdateOrderStatus()
  const next = allowedNextStatuses('CUSTOMER', shipment.status)

  const cancel = async () => {
    const confirmed = await confirm({
      title: 'Cancel this shipment?',
      description:
        paymentStatus === 'PAID'
          ? 'Its items will not be delivered and its amount will be refunded.'
          : 'Its items will not be delivered and you will not pay for them.',
      confirmText: 'Cancel shipment',
      cancelText: 'Keep it',
      destructive: true,
    })
    if (confirmed) updateStatus.mutate({ id: shipment.id, status: 'CANCELLED' })
  }

  return (
    <>
      {next.includes('CANCELLED') && (
        <Button
          size="sm"
          variant="outline"
          disabled={updateStatus.isPending}
          onClick={cancel}
        >
          Cancel
        </Button>
      )}
      {next.includes('DELIVERED') && (
        <Button
          size="sm"
          disabled={updateStatus.isPending}
          onClick={() =>
            updateStatus.mutate({ id: shipment.id, status: 'DELIVERED' })
          }
        >
          Confirm delivery
        </Button>
      )}
    </>
  )
}

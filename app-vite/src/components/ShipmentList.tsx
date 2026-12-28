import { money } from '@/lib/format'
import type { Purchase } from '@/lib/types'
import { OrderItems } from '@/components/OrderItems'
import { ShipmentActions } from '@/components/ShipmentActions'
import { OrderStatusBadge } from '@/components/badges'

export function ShipmentList({ purchase }: { purchase: Purchase }) {
  const { shipments, paymentStatus, note } = purchase

  return (
    <div className="space-y-4 bg-muted/40 p-4">
      {shipments.map((shipment) => (
        <section
          key={shipment.id}
          aria-label={`Shipment ${shipment.number}`}
          className="rounded-lg border bg-background"
        >
          <div className="flex min-h-14 flex-wrap items-center gap-3 border-b px-4 py-2">
            <span className="font-medium">
              Shipment {shipment.number}
              {shipments.length > 1 && (
                <span className="text-muted-foreground">
                  {' '}
                  of {shipments.length}
                </span>
              )}
            </span>
            <OrderStatusBadge status={shipment.status} />
            {shipment.refundedAt && (
              <span className="text-sm text-muted-foreground">
                {money(shipment.totalPrice)} refunded
              </span>
            )}
            <div className="ml-auto flex items-center gap-2">
              {shipments.length > 1 && (
                <ShipmentActions
                  shipment={shipment}
                  paymentStatus={paymentStatus}
                />
              )}
              <span className="ml-2 font-medium">
                {money(shipment.totalPrice)}
              </span>
            </div>
          </div>
          <OrderItems items={shipment.items} />
        </section>
      ))}
      {note && <p className="text-sm text-muted-foreground">Note: {note}</p>}
    </div>
  )
}

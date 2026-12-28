import { OrderStatus } from '@prisma/client'

interface OrderPart {
  status: OrderStatus
  totalPrice: unknown
  refundedAt: Date | null
}

const sum = (orders: OrderPart[]) => orders.reduce((total, order) => total + Number(order.totalPrice), 0).toFixed(2)

/**
 * One status for the whole purchase. Cancelled orders count only when nothing
 * else is left; orders at different stages read as SHIPPED once everything is on
 * its way, otherwise as PROCESSING.
 */
export function purchaseStatus(statuses: OrderStatus[]): OrderStatus {
  const active = new Set(statuses.filter((status) => status !== OrderStatus.CANCELLED))
  if (active.size === 0) return OrderStatus.CANCELLED
  if (active.size === 1) return [...active][0]
  const onItsWay: OrderStatus[] = [OrderStatus.SHIPPED, OrderStatus.DELIVERED]
  return [...active].every((status) => onItsWay.includes(status)) ? OrderStatus.SHIPPED : OrderStatus.PROCESSING
}

/**
 * Money totals of a purchase, as strings like every other price:
 * `orderedTotal` covers all orders, `totalPrice` leaves out the cancelled ones.
 */
export function purchaseTotals(orders: OrderPart[]) {
  return {
    orderedTotal: sum(orders),
    totalPrice: sum(orders.filter((order) => order.status !== OrderStatus.CANCELLED)),
    refundedTotal: sum(orders.filter((order) => order.refundedAt)),
  }
}

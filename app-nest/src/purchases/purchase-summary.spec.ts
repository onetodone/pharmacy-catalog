import { OrderStatus } from '@prisma/client'
import { purchaseStatus, purchaseTotals } from './purchase-summary'

const { PENDING, PROCESSING, SHIPPED, DELIVERED, CANCELLED } = OrderStatus

describe('purchaseStatus', () => {
  it.each([
    [[PENDING, PENDING], PENDING],
    [[PENDING, SHIPPED], PROCESSING],
    [[PENDING, DELIVERED], PROCESSING],
    [[PROCESSING, SHIPPED], PROCESSING],
    [[SHIPPED, DELIVERED], SHIPPED],
    [[DELIVERED, DELIVERED], DELIVERED],
    [[DELIVERED, CANCELLED], DELIVERED],
    [[CANCELLED, CANCELLED], CANCELLED],
  ])('reads %j as %s', (statuses, expected) => {
    expect(purchaseStatus(statuses)).toBe(expected)
  })
})

describe('purchaseTotals', () => {
  it('leaves cancelled orders out of the total and adds up refunds', () => {
    expect(
      purchaseTotals([
        { status: SHIPPED, totalPrice: '10.10', refundedAt: null },
        { status: CANCELLED, totalPrice: '20.20', refundedAt: new Date() },
        { status: CANCELLED, totalPrice: '5.00', refundedAt: null },
      ]),
    ).toEqual({ orderedTotal: '35.30', totalPrice: '10.10', refundedTotal: '20.20' })
  })
})

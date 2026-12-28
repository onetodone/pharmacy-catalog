import { Prisma } from '@prisma/client'

/**
 * Locks the purchase row until the transaction ends and returns its current state.
 * Payments and order status changes take this lock first, so they run one after
 * another and never act on a stale payment or order status.
 */
export function lockPurchase(tx: Prisma.TransactionClient, id: number) {
  return tx.purchase.update({ where: { id }, data: { updatedAt: new Date() } })
}

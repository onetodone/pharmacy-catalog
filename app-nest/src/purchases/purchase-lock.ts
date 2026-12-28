import { Prisma } from '@prisma/client'

/**
 * Locks the purchase row until the transaction ends and returns its current state.
 * Payments, payouts and order status changes take this lock first, so they run one after
 * another and never act on a stale payment or order status.
 */
export function lockPurchase(tx: Prisma.TransactionClient, id: number) {
  return tx.purchase.update({ where: { id }, data: { updatedAt: new Date() } })
}

/** Locks several purchases like `lockPurchase`, always in id order so that two callers cannot deadlock. */
export async function lockPurchases(tx: Prisma.TransactionClient, ids: number[]) {
  if (ids.length === 0) return
  await tx.$queryRaw`SELECT "id" FROM "purchases" WHERE "id" IN (${Prisma.join(ids)}) ORDER BY "id" FOR UPDATE`
}

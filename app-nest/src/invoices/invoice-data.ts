import { OrderStatus, PaymentStatus, Prisma } from '@prisma/client'
import { Company } from './company'

export const invoiceInclude = {
  customer: { select: { name: true, managerName: true, address: true, taxId: true, email: true } },
  orders: {
    select: {
      status: true,
      refundedAt: true,
      items: {
        select: { quantity: true, price: true, totalPrice: true, product: { select: { name: true, code: true } } },
        orderBy: { id: 'asc' },
      },
    },
    orderBy: { id: 'asc' },
  },
} satisfies Prisma.PurchaseInclude

export type InvoicePurchase = Prisma.PurchaseGetPayload<{ include: typeof invoiceInclude }>

export interface InvoiceLine {
  name: string
  code: string
  quantity: number
  price: string
  total: string
  refunded: boolean
}

export interface Invoice {
  number: string
  orderCode: string
  issuedAt: Date
  seller: Company
  customer: InvoicePurchase['customer']
  lines: InvoiceLine[]
  subtotal: string
  refunded: string
  total: string
  paid: boolean
  amountDue: string
}

/** Invoices are numbered after their order: ORD-00042 is billed by INV-00042. */
export function invoiceNumber(purchaseCode: string): string {
  return purchaseCode.replace(/^ORD-/, 'INV-')
}

/**
 * One invoice from the company for the whole purchase, without any trace of the
 * suppliers. Orders cancelled before the payment were never billed and are left
 * out; those cancelled after it stay listed and are deducted as refunds.
 * Returns `null` when nothing is left to bill.
 */
export function buildInvoice(purchase: InvoicePurchase, seller: Company): Invoice | null {
  const billed = purchase.orders.filter((order) => order.status !== OrderStatus.CANCELLED || order.refundedAt)
  if (billed.length === 0) return null

  let subtotal = new Prisma.Decimal(0)
  let refunded = new Prisma.Decimal(0)
  const lines = billed.flatMap((order) =>
    order.items.map((item) => {
      subtotal = subtotal.plus(item.totalPrice)
      if (order.refundedAt) refunded = refunded.plus(item.totalPrice)
      return {
        name: item.product.name,
        code: item.product.code,
        quantity: item.quantity,
        price: item.price.toFixed(2),
        total: item.totalPrice.toFixed(2),
        refunded: !!order.refundedAt,
      }
    }),
  )
  const total = subtotal.minus(refunded).toFixed(2)
  const paid = purchase.paymentStatus === PaymentStatus.PAID

  return {
    number: invoiceNumber(purchase.code),
    orderCode: purchase.code,
    issuedAt: purchase.createdAt,
    seller,
    customer: purchase.customer,
    lines,
    subtotal: subtotal.toFixed(2),
    refunded: refunded.toFixed(2),
    total,
    paid,
    amountDue: paid ? '0.00' : total,
  }
}

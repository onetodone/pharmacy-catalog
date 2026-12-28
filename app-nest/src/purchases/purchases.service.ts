import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { OrderStatus, PaymentStatus, Prisma } from '@prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { AuthUser } from '../common/auth-user'
import { paginate } from '../common/dto/pagination.dto'
import { ListOrdersDto } from '../orders/dto/order.dto'
import { lockPurchase } from './purchase-lock'
import { purchaseStatus, purchaseTotals } from './purchase-summary'

const purchaseInclude = {
  orders: {
    include: { items: { include: { product: { select: { id: true, name: true, code: true } } } } },
    orderBy: { id: 'asc' },
  },
} satisfies Prisma.PurchaseInclude

type PurchaseWithOrders = Prisma.PurchaseGetPayload<{ include: typeof purchaseInclude }>

const PAYABLE_STATUSES: PaymentStatus[] = [PaymentStatus.UNPAID, PaymentStatus.DECLINED]

/** The customer's side of an order: one purchase, with a shipment per supplier. */
@Injectable()
export class PurchasesService {
  constructor(private readonly prisma: PrismaService) {}

  /** `status` matches purchases with at least one shipment in that status. */
  async list(user: AuthUser, dto: ListOrdersDto) {
    const where: Prisma.PurchaseWhereInput = { customerId: user.id }
    if (dto.status) where.orders = { some: { status: dto.status } }
    if (dto.paymentStatus) where.paymentStatus = dto.paymentStatus
    if (dto.search) where.code = { contains: dto.search, mode: 'insensitive' }

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.purchase.findMany({
        where,
        include: purchaseInclude,
        orderBy: { id: 'desc' },
        skip: (dto.page - 1) * dto.pageSize,
        take: dto.pageSize,
      }),
      this.prisma.purchase.count({ where }),
    ])
    return paginate(rows.map(present), total, dto)
  }

  async getOne(user: AuthUser, id: number) {
    const purchase = await this.prisma.purchase.findUnique({ where: { id }, include: purchaseInclude })
    if (!purchase || purchase.customerId !== user.id) throw new NotFoundException('Order not found')
    return present(purchase)
  }

  /** Demo payment: marks the whole purchase as paid without charging anything. */
  async pay(user: AuthUser, id: number) {
    await this.getOne(user, id)
    await this.prisma.$transaction(async (tx) => {
      const { paymentStatus } = await lockPurchase(tx, id)
      const active = await tx.order.count({ where: { purchaseId: id, status: { not: OrderStatus.CANCELLED } } })
      if (!active || !PAYABLE_STATUSES.includes(paymentStatus)) {
        throw new BadRequestException('This order cannot be paid')
      }
      await tx.purchase.update({ where: { id }, data: { paymentStatus: PaymentStatus.PAID } })
    })
    return this.getOne(user, id)
  }

  /**
   * Withdrawing a payment also withdraws the refunds made from it. It is refused
   * while a supplier holds a payout from that payment.
   */
  async setPaymentStatus(id: number, next: PaymentStatus) {
    await this.prisma.$transaction(async (tx) => {
      await lockPurchase(tx, id)
      await tx.purchase.update({ where: { id }, data: { paymentStatus: next } })
      if (next !== PaymentStatus.PAID) {
        const paidOut = await tx.order.count({ where: { purchaseId: id, paidOutAt: { not: null } } })
        if (paidOut) {
          throw new BadRequestException('A supplier has already been paid for this order. Undo the payout first')
        }
        await tx.order.updateMany({ where: { purchaseId: id }, data: { refundedAt: null } })
      }
    })
  }
}

/** Picks the fields a customer may see: shipments are numbered, their supplier is left out. */
function present({ orders, ...purchase }: PurchaseWithOrders) {
  return {
    ...purchase,
    status: purchaseStatus(orders.map((order) => order.status)),
    ...purchaseTotals(orders),
    shipments: orders.map((order, index) => ({
      id: order.id,
      number: index + 1,
      status: order.status,
      totalPrice: order.totalPrice,
      refundedAt: order.refundedAt,
      updatedAt: order.updatedAt,
      items: order.items,
    })),
  }
}

import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { OrderStatus, PaymentStatus, Prisma, Role } from '@prisma/client'
import { AuthUser } from '../common/auth-user'
import { paginate } from '../common/dto/pagination.dto'
import { PrismaService } from '../prisma/prisma.service'
import { lockPurchase, lockPurchases } from '../purchases/purchase-lock'
import { ListPayoutsDto, PayoutStatus } from './dto/payout.dto'

const PAID_OUT = { paidOutAt: { not: null } } satisfies Prisma.OrderWhereInput

/** The customer has paid the company, the order stands, and the supplier has not been paid yet. */
const DUE = {
  paidOutAt: null,
  status: { not: OrderStatus.CANCELLED },
  purchase: { paymentStatus: PaymentStatus.PAID },
} satisfies Prisma.OrderWhereInput

const payoutSelect = {
  id: true,
  code: true,
  status: true,
  totalPrice: true,
  paidOutAt: true,
  createdAt: true,
  supplier: { select: { id: true, name: true } },
  purchase: { select: { id: true, code: true } },
} satisfies Prisma.OrderSelect

/** What the company owes its suppliers: the full total of every paid order they fulfil. */
@Injectable()
export class PayoutsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUser, dto: ListPayoutsDto) {
    const isAdmin = user.role === Role.ADMIN
    const and: Prisma.OrderWhereInput[] = [
      dto.status ? (dto.status === 'DUE' ? DUE : PAID_OUT) : { OR: [DUE, PAID_OUT] },
    ]
    if (dto.search) {
      const code = { contains: dto.search, mode: 'insensitive' } as const
      and.push(isAdmin ? { OR: [{ code }, { purchase: { code } }] } : { code })
    }
    const where: Prisma.OrderWhereInput = { supplierId: isAdmin ? dto.supplierId : user.id, AND: and }

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        select: payoutSelect,
        orderBy: { id: 'desc' },
        skip: (dto.page - 1) * dto.pageSize,
        take: dto.pageSize,
      }),
      this.prisma.order.count({ where }),
    ])

    return paginate(
      rows.map(({ id, code, status, totalPrice, paidOutAt, createdAt, supplier, purchase }) => ({
        orderId: id,
        orderCode: code,
        orderStatus: status,
        orderedAt: createdAt,
        amount: totalPrice,
        status: (paidOutAt ? 'PAID' : 'DUE') satisfies PayoutStatus,
        paidOutAt,
        // A supplier is not told that the order is part of a larger purchase.
        ...(isAdmin && { supplier, purchase }),
      })),
      total,
      dto,
    )
  }

  /** Due and paid totals per supplier; a supplier gets only their own. */
  async summary(user: AuthUser) {
    const scope: Prisma.OrderWhereInput = user.role === Role.ADMIN ? {} : { supplierId: user.id }
    const totals = (where: Prisma.OrderWhereInput) =>
      this.prisma.order.groupBy({
        by: ['supplierId'],
        where: { ...scope, ...where },
        _sum: { totalPrice: true },
        _count: { _all: true },
      })

    const [due, paid, suppliers] = await Promise.all([
      totals(DUE),
      totals(PAID_OUT),
      this.prisma.user.findMany({
        where: user.role === Role.ADMIN ? { role: Role.SUPPLIER } : { id: user.id },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
    ])

    return suppliers.map((supplier) => {
      const dueRow = due.find((row) => row.supplierId === supplier.id)
      const paidRow = paid.find((row) => row.supplierId === supplier.id)
      return {
        supplier,
        dueOrders: dueRow?._count._all ?? 0,
        dueTotal: (dueRow?._sum.totalPrice ?? new Prisma.Decimal(0)).toFixed(2),
        paidTotal: (paidRow?._sum.totalPrice ?? new Prisma.Decimal(0)).toFixed(2),
      }
    })
  }

  /** Records that the supplier has been paid for one order. */
  async payOrder(orderId: number) {
    await this.changeOrder(orderId, async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id: orderId, ...DUE },
        data: { paidOutAt: new Date() },
      })
      if (count === 0) throw new BadRequestException('Nothing is due for this order')
    })
    return { ok: true }
  }

  /** Withdraws a payout recorded by mistake. */
  async undoOrder(orderId: number) {
    await this.changeOrder(orderId, async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id: orderId, ...PAID_OUT },
        data: { paidOutAt: null },
      })
      if (count === 0) throw new BadRequestException('This order has not been paid out')
    })
    return { ok: true }
  }

  /**
   * Records a payout of everything due to a supplier. `amount` is the total the
   * admin confirmed: when it no longer matches, nothing is recorded.
   */
  async paySupplier(supplierId: number, amount: number) {
    return this.prisma.$transaction(async (tx) => {
      const candidates = await tx.order.findMany({
        where: { supplierId, ...DUE },
        select: { id: true, purchaseId: true },
      })
      await lockPurchases(tx, [...new Set(candidates.map((order) => order.purchaseId))])

      const due = { id: { in: candidates.map((order) => order.id) }, ...DUE }
      const { _sum, _count } = await tx.order.aggregate({ where: due, _sum: { totalPrice: true }, _count: true })
      if (!_sum.totalPrice?.equals(amount)) {
        throw new ConflictException('The amount due has changed. Check it and try again')
      }
      await tx.order.updateMany({ where: due, data: { paidOutAt: new Date() } })
      return { orders: _count, amount: _sum.totalPrice.toFixed(2) }
    })
  }

  private async changeOrder(id: number, change: (tx: Prisma.TransactionClient) => Promise<void>) {
    const order = await this.prisma.order.findUnique({ where: { id }, select: { purchaseId: true } })
    if (!order) throw new NotFoundException('Order not found')
    await this.prisma.$transaction(async (tx) => {
      await lockPurchase(tx, order.purchaseId)
      await change(tx)
    })
  }
}

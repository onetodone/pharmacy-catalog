import { randomUUID } from 'node:crypto'
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common'
import { OrderStatus, PaymentStatus, Prisma, Product, Role } from '@prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { AuthUser } from '../common/auth-user'
import { paginate } from '../common/dto/pagination.dto'
import { omit } from '../common/omit'
import { lockPurchase } from '../purchases/purchase-lock'
import { PurchasesService } from '../purchases/purchases.service'
import { CheckoutDto, ListOrdersDto } from './dto/order.dto'
import { allowedNextStatuses } from './order-status'

const orderInclude = {
  items: {
    include: { product: { select: { id: true, name: true, code: true } } },
  },
  customer: { select: { id: true, name: true, email: true } },
  supplier: { select: { id: true, name: true, email: true } },
  purchase: { select: { id: true, code: true, paymentStatus: true, note: true } },
} satisfies Prisma.OrderInclude

type OrderWithRelations = Prisma.OrderGetPayload<{ include: typeof orderInclude }>

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly purchases: PurchasesService,
  ) {}

  private get minOrderTotal(): number {
    return Number(process.env.MIN_ORDER_TOTAL ?? 0)
  }

  async checkout(user: AuthUser, dto: CheckoutDto) {
    // Merge duplicate lines.
    const merged = new Map<number, number>()
    for (const item of dto.items) {
      merged.set(item.productId, (merged.get(item.productId) ?? 0) + item.quantity)
    }
    const productIds = [...merged.keys()]

    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds }, archived: false },
    })
    if (products.length !== productIds.length) {
      throw new BadRequestException('One or more products are no longer available')
    }

    for (const product of products) {
      const qty = merged.get(product.id)!
      if (product.quantity < qty) {
        throw new BadRequestException(`"${product.name}" only has ${product.quantity} left in stock`)
      }
    }

    // Group by supplier (product.ownerId) -> one order per supplier.
    const bySupplier = new Map<number, typeof products>()
    for (const product of products) {
      const list = bySupplier.get(product.ownerId) ?? []
      list.push(product)
      bySupplier.set(product.ownerId, list)
    }
    for (const supplierProducts of bySupplier.values()) {
      const total = supplierProducts.reduce((sum, p) => sum + Number(p.price) * merged.get(p.id)!, 0)
      if (total < this.minOrderTotal) {
        // The customer does not know the suppliers, so the message names the products.
        throw new BadRequestException(
          `The minimum order total is $${this.minOrderTotal.toFixed(2)} for products shipped together: ` +
            supplierProducts.map((p) => p.name).join(', '),
        )
      }
    }

    const createdIds = await this.prisma.$transaction(async (tx) => {
      await this.reserveStock(tx, products, merged)

      const purchase = await tx.purchase.create({
        data: { code: randomUUID(), customerId: user.id, note: dto.note ?? '' },
      })
      await tx.purchase.update({
        where: { id: purchase.id },
        data: { code: `ORD-${String(purchase.id).padStart(5, '0')}` },
      })

      const ids: number[] = []
      for (const [supplierId, supplierProducts] of bySupplier) {
        const items = supplierProducts.map((product) => {
          const quantity = merged.get(product.id)!
          const price = Number(product.price)
          return {
            productId: product.id,
            quantity,
            price,
            totalPrice: Number((price * quantity).toFixed(2)),
          }
        })
        const orderTotal = items.reduce((sum, i) => sum + i.totalPrice, 0)

        const order = await tx.order.create({
          data: {
            code: randomUUID(),
            purchaseId: purchase.id,
            customerId: user.id,
            supplierId,
            status: OrderStatus.PENDING,
            totalPrice: Number(orderTotal.toFixed(2)),
            items: { create: items },
          },
        })

        // Final human-readable code: "SSS-NNNNN".
        await tx.order.update({
          where: { id: order.id },
          data: {
            code: `${String(supplierId).padStart(3, '0')}-${String(order.id).padStart(5, '0')}`,
          },
        })

        ids.push(order.id)
      }
      return ids
    })

    const orders = await this.prisma.order.findMany({
      where: { id: { in: createdIds } },
      include: orderInclude,
      orderBy: { id: 'asc' },
    })
    return orders.map((order) => this.present(user, order))
  }

  async list(user: AuthUser, dto: ListOrdersDto) {
    const where: Prisma.OrderWhereInput = {}
    if (user.role === Role.SUPPLIER) where.supplierId = user.id
    if (user.role === Role.CUSTOMER) where.customerId = user.id
    if (dto.status) where.status = dto.status
    if (dto.paymentStatus) where.purchase = { paymentStatus: dto.paymentStatus }
    if (dto.search) {
      const code = { contains: dto.search, mode: 'insensitive' } as const
      if (user.role === Role.SUPPLIER) where.code = code
      else where.OR = [{ code }, { purchase: { code } }]
    }

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        include: orderInclude,
        orderBy: [{ purchaseId: 'desc' }, { id: 'asc' }],
        skip: (dto.page - 1) * dto.pageSize,
        take: dto.pageSize,
      }),
      this.prisma.order.count({ where }),
    ])

    return paginate(
      rows.map((row) => this.present(user, row)),
      total,
      dto,
    )
  }

  async getOne(user: AuthUser, id: number) {
    const order = await this.prisma.order.findUnique({ where: { id }, include: orderInclude })
    if (!order || !this.canSee(user, order)) throw new NotFoundException('Order not found')
    return this.present(user, order)
  }

  /**
   * Cancelling returns the stock and, on a paid purchase, records a refund.
   * Reopening a cancelled order takes the stock again and withdraws the refund.
   * An order paid out to its supplier cannot be cancelled until the payout is undone.
   */
  async updateStatus(user: AuthUser, id: number, next: OrderStatus) {
    const { purchaseId } = await this.getVisible(user, id)

    const updated = await this.prisma.$transaction(async (tx) => {
      const { paymentStatus } = await lockPurchase(tx, purchaseId)
      const order = await tx.order.findUniqueOrThrow({
        where: { id },
        include: { items: { orderBy: { productId: 'asc' }, include: { product: true } } },
      })
      if (!allowedNextStatuses(user.role, order.status).includes(next)) {
        throw new ForbiddenException(`Cannot move an order from ${order.status} to ${next}`)
      }

      if (next === OrderStatus.CANCELLED) this.assertNotPaidOut(user, order)

      const paid = paymentStatus === PaymentStatus.PAID
      let refundedAt = order.refundedAt
      if (order.status === OrderStatus.CANCELLED) {
        if (paid && !order.refundedAt) {
          throw new BadRequestException('This order was cancelled before the payment and is not covered by it')
        }
        await this.reserveStock(
          tx,
          order.items.map((item) => item.product),
          new Map(order.items.map((item) => [item.productId, item.quantity])),
        )
        refundedAt = null
      }
      if (next === OrderStatus.CANCELLED) {
        if (paid) refundedAt = new Date()
        for (const item of order.items) {
          await tx.product.update({
            where: { id: item.productId },
            data: { quantity: { increment: item.quantity } },
          })
        }
      }
      return tx.order.update({
        where: { id },
        data: { status: next, refundedAt },
        include: orderInclude,
      })
    })
    return this.present(user, updated)
  }

  /** Pays the whole purchase the order belongs to. */
  async pay(user: AuthUser, id: number) {
    const { purchaseId } = await this.getVisible(user, id)
    await this.purchases.pay(user, purchaseId)
    return this.getOne(user, id)
  }

  /** Sets the payment status of the whole purchase the order belongs to. */
  async updatePaymentStatus(user: AuthUser, id: number, next: PaymentStatus) {
    const { purchaseId } = await this.getVisible(user, id)
    await this.purchases.setPaymentStatus(purchaseId, next)
    return this.getOne(user, id)
  }

  /** Deletes the order, and its purchase once no other order is left in it. */
  async remove(user: AuthUser, id: number) {
    const { purchaseId } = await this.getVisible(user, id)
    await this.prisma.$transaction(async (tx) => {
      await lockPurchase(tx, purchaseId)
      this.assertNotPaidOut(user, await tx.order.findUniqueOrThrow({ where: { id } }))
      await tx.order.delete({ where: { id } })
      await tx.purchase.deleteMany({ where: { id: purchaseId, orders: { none: {} } } })
    })
    return { ok: true }
  }

  /**
   * Takes the ordered quantities off the stock. The stock check is part of each
   * update, so concurrent checkouts cannot oversell; the fixed product order keeps
   * them from deadlocking.
   */
  private async reserveStock(tx: Prisma.TransactionClient, products: Product[], quantities: Map<number, number>) {
    for (const product of [...products].sort((a, b) => a.id - b.id)) {
      const quantity = quantities.get(product.id)!
      const { count } = await tx.product.updateMany({
        where: { id: product.id, archived: false, quantity: { gte: quantity } },
        data: { quantity: { decrement: quantity } },
      })
      if (count === 0) throw new BadRequestException(`"${product.name}" is no longer available in this quantity`)
    }
  }

  private assertNotPaidOut(user: AuthUser, order: { paidOutAt: Date | null }) {
    if (!order.paidOutAt) return
    throw new BadRequestException(
      user.role === Role.CUSTOMER
        ? 'This shipment can no longer be cancelled'
        : 'The supplier has already been paid for this order. Undo the payout first',
    )
  }

  private async getVisible(user: AuthUser, id: number) {
    const order = await this.prisma.order.findUnique({ where: { id } })
    if (!order || !this.canSee(user, order)) throw new NotFoundException('Order not found')
    return order
  }

  /**
   * Payment status and note live on the purchase and are returned with the order.
   * Customers must not learn which supplier fulfils an order or that one is paid for it; suppliers must not
   * learn that it is part of a larger purchase.
   */
  private present(user: AuthUser, { purchase, ...order }: OrderWithRelations) {
    const { paymentStatus, note, ...ref } = purchase
    const row = { ...order, paymentStatus, note }
    if (user.role === Role.SUPPLIER) return omit(row, 'purchaseId')
    const withPurchase = { ...row, purchase: ref }
    return user.role === Role.CUSTOMER ? omit(withPurchase, 'supplier', 'supplierId', 'paidOutAt') : withPurchase
  }

  private canSee(user: AuthUser, order: { customerId: number; supplierId: number }) {
    if (user.role === Role.ADMIN) return true
    if (user.role === Role.SUPPLIER) return order.supplierId === user.id
    return order.customerId === user.id
  }
}

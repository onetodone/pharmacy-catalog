import { Injectable } from '@nestjs/common'
import { OrderStatus, PaymentStatus, Prisma, Role } from '@prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { AuthUser } from '../common/auth-user'
import { omit } from '../common/omit'
import { LOW_STOCK_THRESHOLD } from '../common/stock'
import { intervalStarts, Period, resolvePeriod } from './period'

const TOP_LIMIT = 10

/** An order counts as a sale once its purchase is paid, unless the order is cancelled. */
const SOLD = {
  status: { not: OrderStatus.CANCELLED },
  purchase: { paymentStatus: PaymentStatus.PAID },
} satisfies Prisma.OrderWhereInput

function countByStatus(groups: { status: OrderStatus; _count: { _all: number } }[]) {
  const counts = Object.fromEntries(Object.values(OrderStatus).map((s) => [s, 0])) as Record<OrderStatus, number>
  for (const g of groups) counts[g.status] = g._count._all
  return counts
}

@Injectable()
export class StatsService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(user: AuthUser) {
    const isAdmin = user.role === Role.ADMIN
    const productWhere: Prisma.ProductWhereInput = isAdmin ? {} : { ownerId: user.id }
    const orderWhere: Prisma.OrderWhereInput = isAdmin ? {} : { supplierId: user.id }

    const [productCount, lowStock, orderGroups, revenueAgg, recentOrders, latestPosts, userCounts] = await Promise.all([
      this.prisma.product.count({ where: { ...productWhere, archived: false } }),
      this.prisma.product.count({
        where: { ...productWhere, archived: false, quantity: { lte: LOW_STOCK_THRESHOLD } },
      }),
      this.prisma.order.groupBy({ by: ['status'], where: orderWhere, _count: { _all: true } }),
      this.prisma.order.aggregate({
        where: { ...orderWhere, ...SOLD },
        _sum: { totalPrice: true },
      }),
      this.prisma.order.findMany({
        where: orderWhere,
        orderBy: { id: 'desc' },
        take: 5,
        include: {
          customer: { select: { name: true } },
          supplier: { select: { name: true } },
          purchase: { select: { paymentStatus: true } },
        },
      }),
      this.prisma.post.findMany({
        orderBy: { id: 'desc' },
        take: 3,
        include: { author: { select: { name: true } } },
      }),
      isAdmin ? this.prisma.user.groupBy({ by: ['role'], _count: { _all: true } }) : Promise.resolve([]),
    ])

    const ordersByStatus = countByStatus(orderGroups)
    const usersByRole = Object.fromEntries(
      (userCounts as { role: Role; _count: { _all: number } }[]).map((g) => [g.role, g._count._all]),
    )

    return {
      productCount,
      lowStock,
      orderCount: Object.values(ordersByStatus).reduce((a, b) => a + b, 0),
      ordersByStatus,
      paidRevenue: Number(revenueAgg._sum.totalPrice ?? 0),
      recentOrders: recentOrders.map(({ purchase, ...order }) => ({
        ...(isAdmin ? order : omit(order, 'purchaseId')),
        paymentStatus: purchase.paymentStatus,
      })),
      latestPosts,
      usersByRole,
    }
  }

  /**
   * Sales of a period, dated by when the order was placed. A supplier gets only
   * their own orders and no breakdown by supplier or customer.
   */
  async sales(user: AuthUser, period: Period) {
    const isAdmin = user.role === Role.ADMIN
    const scope: Prisma.OrderWhereInput = isAdmin ? {} : { supplierId: user.id }
    const now = new Date()

    const first =
      period === 'all' ? await this.prisma.order.aggregate({ where: scope, _min: { createdAt: true } }) : null
    const range = resolvePeriod(period, now, first?._min.createdAt ?? null)

    const placed: Prisma.OrderWhereInput = { ...scope, createdAt: { gte: range.from, lte: now } }
    const sold: Prisma.OrderWhereInput = { ...placed, ...SOLD }

    const [totals, statusGroups, timeline, itemGroups, supplierGroups, customerGroups] = await Promise.all([
      this.prisma.order.aggregate({ where: sold, _sum: { totalPrice: true }, _count: { _all: true } }),
      this.prisma.order.groupBy({ by: ['status'], where: placed, _count: { _all: true } }),
      this.prisma.$queryRaw<{ date: string; sales: Prisma.Decimal; orders: number }[]>`
        SELECT to_char(date_trunc(${range.interval}, o."createdAt"), 'YYYY-MM-DD') AS "date",
               SUM(o."totalPrice") AS "sales",
               COUNT(*)::int AS "orders"
        FROM "orders" o
        JOIN "purchases" p ON p."id" = o."purchaseId"
        WHERE p."paymentStatus"::text = ${PaymentStatus.PAID}
          AND o."status"::text <> ${OrderStatus.CANCELLED}
          AND o."createdAt" >= ${range.from.toISOString()}::timestamp
          AND o."createdAt" <= ${now.toISOString()}::timestamp
          ${isAdmin ? Prisma.empty : Prisma.sql`AND o."supplierId" = ${user.id}`}
        GROUP BY 1`,
      this.prisma.orderItem.groupBy({
        by: ['productId'],
        where: { order: sold },
        _sum: { totalPrice: true, quantity: true },
        orderBy: [{ _sum: { totalPrice: 'desc' } }, { productId: 'asc' }],
      }),
      isAdmin ? this.salesByParty('supplierId', sold) : null,
      isAdmin ? this.salesByParty('customerId', sold, TOP_LIMIT) : null,
    ])

    const products = await this.prisma.product.findMany({
      where: { id: { in: itemGroups.map((g) => g.productId) } },
      select: { id: true, name: true, code: true, category: { select: { id: true, name: true } } },
    })
    const productById = new Map(products.map((p) => [p.id, p]))

    const categories = new Map<number, { id: number; name: string; sales: Prisma.Decimal }>()
    let units = 0
    for (const g of itemGroups) {
      units += g._sum.quantity ?? 0
      const category = productById.get(g.productId)?.category
      if (!category) continue
      const sales = (categories.get(category.id)?.sales ?? new Prisma.Decimal(0)).add(g._sum.totalPrice ?? 0)
      categories.set(category.id, { ...category, sales })
    }

    const pointByDate = new Map(timeline.map((t) => [t.date, t]))
    const sales = Number(totals._sum.totalPrice ?? 0)
    const orders = totals._count._all

    return {
      period,
      interval: range.interval,
      totals: { sales, orders, units, averageOrder: orders ? Number((sales / orders).toFixed(2)) : 0 },
      timeline: intervalStarts(range, now).map((date) => {
        const point = pointByDate.get(date)
        return { date, sales: Number(point?.sales ?? 0), orders: point?.orders ?? 0 }
      }),
      ordersByStatus: countByStatus(statusGroups),
      topProducts: itemGroups.slice(0, TOP_LIMIT).map((g) => {
        const product = productById.get(g.productId)
        return {
          id: g.productId,
          name: product?.name ?? '',
          code: product?.code ?? '',
          units: g._sum.quantity ?? 0,
          sales: Number(g._sum.totalPrice ?? 0),
        }
      }),
      categories: [...categories.values()]
        .map((c) => ({ ...c, sales: Number(c.sales) }))
        .sort((a, b) => b.sales - a.sales),
      ...(supplierGroups && { suppliers: supplierGroups }),
      ...(customerGroups && { topCustomers: customerGroups }),
    }
  }

  private async salesByParty(party: 'supplierId' | 'customerId', where: Prisma.OrderWhereInput, take?: number) {
    const groups = await this.prisma.order.groupBy({
      by: [party],
      where,
      _sum: { totalPrice: true },
      _count: { _all: true },
      orderBy: { _sum: { totalPrice: 'desc' } },
      take,
    })
    const users = await this.prisma.user.findMany({
      where: { id: { in: groups.map((g) => g[party]) } },
      select: { id: true, name: true },
    })
    const nameById = new Map(users.map((u) => [u.id, u.name]))
    return groups.map((g) => ({
      id: g[party],
      name: nameById.get(g[party]) ?? '',
      orders: g._count._all,
      sales: Number(g._sum.totalPrice ?? 0),
    }))
  }
}

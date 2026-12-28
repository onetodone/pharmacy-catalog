import request from 'supertest'
import { OrderStatus, PaymentStatus } from '@prisma/client'
import { bearerFor, createE2EApp, E2EContext, resetDatabase } from './utils/e2e-app'
import { createOrder, seedWorld, SeededWorld } from './utils/fixtures'

describe('Sales statistics (e2e)', () => {
  let ctx: E2EContext
  let world: SeededWorld

  beforeAll(async () => {
    ctx = await createE2EApp()
  })

  afterAll(async () => {
    await ctx.app.close()
  })

  const now = new Date()
  const today = now.toISOString().slice(0, 10)
  const thisMonth = `${today.slice(0, 7)}-01`
  const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000)

  const order = (
    supplier: 1 | 2,
    quantity: number,
    over: { status?: OrderStatus; paymentStatus?: PaymentStatus; createdAt?: Date } = {},
  ) =>
    createOrder(ctx.prisma, {
      customerId: world.customer.id,
      supplierId: supplier === 1 ? world.supplier1.id : world.supplier2.id,
      productId: supplier === 1 ? world.productA.id : world.productC.id,
      quantity,
      unitPrice: supplier === 1 ? 10 : 7,
      paymentStatus: PaymentStatus.PAID,
      ...over,
    })
  const sales = async (login: string, period?: string) =>
    request(ctx.server)
      .get('/api/stats/sales')
      .query(period ? { period } : {})
      .set('Authorization', await bearerFor(ctx, login))

  beforeEach(async () => {
    await resetDatabase(ctx.prisma)
    world = await seedWorld(ctx.prisma)
    await order(1, 3)
    await order(1, 2, { status: OrderStatus.DELIVERED, createdAt: daysAgo(20) })
    await order(2, 4)
    await order(1, 5, { status: OrderStatus.CANCELLED })
    await order(1, 6, { paymentStatus: PaymentStatus.UNPAID })
    await order(1, 1, { createdAt: daysAgo(400) })
  })

  it('gives an admin the sales of every supplier in the period', async () => {
    const { status, body } = await sales('admin', '30d')

    expect(status).toBe(200)
    expect(body.interval).toBe('day')
    expect(body.totals).toEqual({ sales: 78, orders: 3, units: 9, averageOrder: 26 })
    expect(body.ordersByStatus).toEqual({ PENDING: 3, PROCESSING: 0, SHIPPED: 0, DELIVERED: 1, CANCELLED: 1 })
    expect(body.topProducts).toEqual([
      { id: world.productA.id, name: 'Product SKU-A', code: 'SKU-A', units: 5, sales: 50 },
      { id: world.productC.id, name: 'Product SKU-C', code: 'SKU-C', units: 4, sales: 28 },
    ])
    expect(body.categories).toEqual([expect.objectContaining({ name: 'Analgesics', sales: 78 })])
    expect(body.suppliers).toEqual([
      { id: world.supplier1.id, name: 'supplier1 Inc', orders: 2, sales: 50 },
      { id: world.supplier2.id, name: 'supplier2 Inc', orders: 1, sales: 28 },
    ])
    expect(body.topCustomers).toEqual([{ id: world.customer.id, name: 'customer1 Inc', orders: 3, sales: 78 }])
  })

  it('splits the sales by interval and keeps the empty ones', async () => {
    const { body } = await sales('admin', '30d')

    expect(body.timeline).toHaveLength(30)
    expect(body.timeline.at(-1)).toEqual({ date: today, sales: 58, orders: 2 })
    expect(body.timeline.find((t: { sales: number }) => t.sales === 20).date).toBe(
      daysAgo(20).toISOString().slice(0, 10),
    )
    expect(body.timeline.filter((t: { sales: number }) => t.sales === 0)).toHaveLength(28)
  })

  it.each(['30d', '12w', '12m', 'year', 'all'])('adds up to the total for %s', async (period) => {
    const { body } = await sales('admin', period)
    const sum = (rows: { sales: number }[]) => rows.reduce((total, row) => total + row.sales, 0)

    expect(sum(body.timeline)).toBe(body.totals.sales)
    expect(sum(body.categories)).toBe(body.totals.sales)
    expect(sum(body.suppliers)).toBe(body.totals.sales)
  })

  it('covers every order with "all" and 12 months by default', async () => {
    const all = await sales('admin', 'all')
    expect(all.body.totals.sales).toBe(88)
    expect(all.body.timeline[0].date).toBe(`${daysAgo(400).toISOString().slice(0, 7)}-01`)

    const byDefault = await sales('admin')
    expect(byDefault.body.period).toBe('12m')
    expect(byDefault.body.timeline).toHaveLength(12)
    expect(byDefault.body.timeline.at(-1).date).toBe(thisMonth)
    expect(byDefault.body.totals.sales).toBe(78)
  })

  it('gives a supplier nothing of another supplier or of the customers', async () => {
    const { status, body } = await sales('supplier2', 'all')

    expect(status).toBe(200)
    expect(body.totals).toEqual({ sales: 28, orders: 1, units: 4, averageOrder: 28 })
    expect(body.timeline).toEqual([{ date: thisMonth, sales: 28, orders: 1 }])
    expect(body.ordersByStatus).toEqual({ PENDING: 1, PROCESSING: 0, SHIPPED: 0, DELIVERED: 0, CANCELLED: 0 })
    expect(body.topProducts.map((p: { code: string }) => p.code)).toEqual(['SKU-C'])
    expect(body.categories).toEqual([expect.objectContaining({ sales: 28 })])
    expect(body).not.toHaveProperty('suppliers')
    expect(body).not.toHaveProperty('topCustomers')
  })

  it('returns zeros when there are no orders', async () => {
    await resetDatabase(ctx.prisma)
    world = await seedWorld(ctx.prisma)

    const { status, body } = await sales('supplier1', 'all')
    expect(status).toBe(200)
    expect(body.totals).toEqual({ sales: 0, orders: 0, units: 0, averageOrder: 0 })
    expect(body.timeline).toEqual([{ date: thisMonth, sales: 0, orders: 0 }])
    expect(body.topProducts).toEqual([])
  })

  it('rejects an unknown period and a customer', async () => {
    expect((await sales('admin', '5y')).status).toBe(400)
    expect((await sales('customer1')).status).toBe(403)
  })
})

import request from 'supertest'
import { OrderStatus, PaymentStatus } from '@prisma/client'
import { bearerFor, createE2EApp, E2EContext, resetDatabase } from './utils/e2e-app'
import { createOrder, seedWorld, SeededWorld } from './utils/fixtures'

describe('Payouts (e2e)', () => {
  let ctx: E2EContext
  let world: SeededWorld
  let asAdmin: string
  let asSupplier1: string
  let asCustomer: string

  beforeAll(async () => {
    ctx = await createE2EApp()
  })

  afterAll(async () => {
    await ctx.app.close()
  })

  beforeEach(async () => {
    await resetDatabase(ctx.prisma)
    world = await seedWorld(ctx.prisma)
    asAdmin = await bearerFor(ctx, 'admin')
    asSupplier1 = await bearerFor(ctx, 'supplier1')
    asCustomer = await bearerFor(ctx, 'customer1')
  })

  const order = (
    supplier: 1 | 2,
    quantity: number,
    over: { status?: OrderStatus; paymentStatus?: PaymentStatus } = {},
  ) =>
    createOrder(ctx.prisma, {
      customerId: world.customer.id,
      supplierId: supplier === 1 ? world.supplier1.id : world.supplier2.id,
      productId: supplier === 1 ? world.productA.id : world.productC.id,
      quantity,
      unitPrice: 10,
      paymentStatus: PaymentStatus.PAID,
      ...over,
    })
  const get = (path: string, as: string) => request(ctx.server).get(`/api/payouts${path}`).set('Authorization', as)
  const post = (path: string, as: string, body: object = {}) =>
    request(ctx.server).post(`/api/payouts${path}`).set('Authorization', as).send(body)
  const cancel = (id: number, as: string) =>
    request(ctx.server)
      .patch(`/api/orders/${id}/status`)
      .set('Authorization', as)
      .send({ status: OrderStatus.CANCELLED })

  it('owes suppliers for paid orders that are not cancelled', async () => {
    const due = await order(1, 3)
    await order(1, 5, { paymentStatus: PaymentStatus.UNPAID })
    await order(1, 7, { status: OrderStatus.CANCELLED })
    await order(2, 2)

    const list = await get('?status=DUE', asAdmin).expect(200)
    expect(list.body.total).toBe(2)
    expect(list.body.data[1]).toMatchObject({ orderId: due.id, amount: '30', status: 'DUE', paidOutAt: null })

    const summary = await get('/summary', asAdmin).expect(200)
    expect(summary.body).toEqual([
      expect.objectContaining({ dueOrders: 1, dueTotal: '30.00', paidTotal: '0.00' }),
      expect.objectContaining({ dueOrders: 1, dueTotal: '20.00', paidTotal: '0.00' }),
    ])
  })

  it('shows a supplier only their own payouts, and a customer none', async () => {
    const own = await order(1, 3)
    await order(2, 2)

    const list = await get(`?supplierId=${world.supplier2.id}`, asSupplier1).expect(200)
    expect(list.body.data.map((p: { orderId: number }) => p.orderId)).toEqual([own.id])
    expect(list.body.data[0]).not.toHaveProperty('purchase')

    const summary = await get('/summary', asSupplier1).expect(200)
    expect(summary.body).toHaveLength(1)
    expect(summary.body[0].supplier.id).toBe(world.supplier1.id)

    await get('', asCustomer).expect(403)
    const orders = await request(ctx.server).get('/api/orders').set('Authorization', asCustomer).expect(200)
    expect(orders.body.data[0]).not.toHaveProperty('paidOutAt')
  })

  it('pays one order out once and can undo it', async () => {
    const { id } = await order(1, 3)
    await post(`/orders/${id}/pay`, asSupplier1).expect(403)
    await post(`/orders/${id}/pay`, asAdmin).expect(200)
    await post(`/orders/${id}/pay`, asAdmin).expect(400)
    expect((await get('/summary', asSupplier1).expect(200)).body[0]).toMatchObject({
      dueTotal: '0.00',
      paidTotal: '30.00',
    })

    await post(`/orders/${id}/undo`, asAdmin).expect(200)
    await post(`/orders/${id}/undo`, asAdmin).expect(400)
  })

  it('pays everything due to one supplier, only for the amount shown', async () => {
    await order(1, 3)
    await order(1, 4)
    await order(2, 2)
    const path = `/suppliers/${world.supplier1.id}/pay`

    await post(path, asAdmin, { amount: 30 }).expect(409)
    expect(await ctx.prisma.order.count({ where: { paidOutAt: { not: null } } })).toBe(0)

    const res = await post(path, asAdmin, { amount: 70 }).expect(200)
    expect(res.body).toEqual({ orders: 2, amount: '70.00' })
    await post(path, asAdmin, { amount: 70 }).expect(409)
    expect((await get('?status=DUE', asAdmin).expect(200)).body.total).toBe(1)
  })

  it('keeps a paid out order from being cancelled, unpaid or deleted', async () => {
    const { id } = await order(1, 3)
    await post(`/orders/${id}/pay`, asAdmin).expect(200)

    await cancel(id, asCustomer).expect(400)
    await request(ctx.server)
      .patch(`/api/orders/${id}/payment-status`)
      .set('Authorization', asAdmin)
      .send({ paymentStatus: 'DECLINED' })
      .expect(400)
    await request(ctx.server).delete(`/api/orders/${id}`).set('Authorization', asAdmin).expect(400)

    await post(`/orders/${id}/undo`, asAdmin).expect(200)
    await cancel(id, asCustomer).expect(200)
    expect((await get('', asAdmin).expect(200)).body.total).toBe(0)
  })

  it('never pays out an order that is cancelled at the same time', async () => {
    const { id } = await order(1, 3)
    const responses = await Promise.all([
      cancel(id, asCustomer),
      post(`/suppliers/${world.supplier1.id}/pay`, asAdmin, { amount: 30 }),
    ])

    expect(responses.filter((r) => r.status === 200)).toHaveLength(1)
    const { status, paidOutAt } = await ctx.prisma.order.findUniqueOrThrow({ where: { id } })
    expect(status === OrderStatus.CANCELLED).toBe(paidOutAt === null)
  })
})

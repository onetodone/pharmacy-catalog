import request from 'supertest'
import { OrderStatus } from '@prisma/client'
import { bearerFor, createE2EApp, E2EContext, resetDatabase } from './utils/e2e-app'
import { createOrder, seedWorld, SeededWorld } from './utils/fixtures'

describe('Purchases (e2e)', () => {
  let ctx: E2EContext
  let world: SeededWorld
  let asCustomer: string
  let asSupplier1: string
  let asAdmin: string

  beforeAll(async () => {
    ctx = await createE2EApp()
  })

  afterAll(async () => {
    await ctx.app.close()
  })

  beforeEach(async () => {
    await resetDatabase(ctx.prisma)
    world = await seedWorld(ctx.prisma)
    asCustomer = await bearerFor(ctx, 'customer1')
    asSupplier1 = await bearerFor(ctx, 'supplier1')
    asAdmin = await bearerFor(ctx, 'admin')
  })

  /** Checks out 3 × productA (30.00, supplier1) and 2 × productC (14.00, supplier2). */
  const checkout = async (): Promise<number> => {
    const res = await request(ctx.server)
      .post('/api/orders/checkout')
      .set('Authorization', asCustomer)
      .send({
        items: [
          { productId: world.productA.id, quantity: 3 },
          { productId: world.productC.id, quantity: 2 },
        ],
        note: 'Back entrance',
      })
      .expect(201)
    return res.body[0].purchase.id
  }
  const get = (id: number, as: string) => request(ctx.server).get(`/api/purchases/${id}`).set('Authorization', as)
  const pay = (id: number, as: string) => request(ctx.server).post(`/api/purchases/${id}/pay`).set('Authorization', as)
  const move = (orderId: number, as: string, status: OrderStatus) =>
    request(ctx.server).patch(`/api/orders/${orderId}/status`).set('Authorization', as).send({ status })

  it('shows a mixed cart as one order with shipments and nothing about the suppliers', async () => {
    const id = await checkout()
    const res = await request(ctx.server).get('/api/purchases').set('Authorization', asCustomer).expect(200)

    expect(res.body.total).toBe(1)
    const [purchase] = res.body.data
    expect(purchase).toMatchObject({
      id,
      code: 'ORD-00001',
      status: 'PENDING',
      paymentStatus: 'UNPAID',
      totalPrice: '44.00',
      note: 'Back entrance',
    })
    expect(purchase.shipments.map((s: { number: number }) => s.number)).toEqual([1, 2])

    const body = JSON.stringify(res.body)
    expect(body).not.toMatch(/supplier/i)
    const orders = await ctx.prisma.order.findMany()
    for (const { code } of orders) expect(body).not.toContain(code)
  })

  it('filters by status, payment status and order number', async () => {
    const id = await checkout()
    const count = async (query: Record<string, string>) =>
      (await request(ctx.server).get('/api/purchases').query(query).set('Authorization', asCustomer).expect(200)).body
        .total

    expect(await count({ status: 'PENDING', paymentStatus: 'UNPAID', search: 'ord-0000' })).toBe(1)
    expect(await count({ status: 'SHIPPED' })).toBe(0)
    await pay(id, asCustomer).expect(200)
    expect(await count({ paymentStatus: 'PAID' })).toBe(1)
  })

  it('takes one payment for every shipment, and each supplier sees their own part as paid', async () => {
    const id = await checkout()
    const res = await pay(id, asCustomer).expect(200)
    expect(res.body.paymentStatus).toBe('PAID')
    await pay(id, asCustomer).expect(400)

    const own = await request(ctx.server).get('/api/orders').set('Authorization', asSupplier1).expect(200)
    expect(own.body.data).toHaveLength(1)
    expect(own.body.data[0]).toMatchObject({ paymentStatus: 'PAID', totalPrice: '30' })
  })

  it('refunds a shipment cancelled after payment and leaves the rest of the order alone', async () => {
    const id = await checkout()
    const { shipments } = (await pay(id, asCustomer).expect(200)).body
    await move(shipments[1].id, asCustomer, OrderStatus.CANCELLED).expect(200)

    const { body } = await get(id, asCustomer).expect(200)
    expect(body).toMatchObject({
      status: 'PENDING',
      orderedTotal: '44.00',
      totalPrice: '30.00',
      refundedTotal: '14.00',
    })
    expect(body.shipments[0].refundedAt).toBeNull()
  })

  it('refunds nothing when the shipment was cancelled before payment', async () => {
    const id = await checkout()
    const { shipments } = (await get(id, asCustomer).expect(200)).body
    await move(shipments[0].id, asCustomer, OrderStatus.CANCELLED).expect(200)

    const { body } = await pay(id, asCustomer).expect(200)
    expect(body).toMatchObject({ totalPrice: '14.00', refundedTotal: '0.00' })

    const stats = await request(ctx.server).get('/api/stats/overview').set('Authorization', asAdmin).expect(200)
    expect(stats.body.paidRevenue).toBe(14)
  })

  it('rejects a payment once every shipment is cancelled', async () => {
    const id = await checkout()
    const { shipments } = (await get(id, asCustomer).expect(200)).body
    for (const shipment of shipments) await move(shipment.id, asCustomer, OrderStatus.CANCELLED).expect(200)
    await pay(id, asCustomer).expect(400)
  })

  it('refunds or never charges a shipment cancelled while the payment runs', async () => {
    const id = await checkout()
    const { shipments } = (await get(id, asCustomer).expect(200)).body
    await Promise.all([pay(id, asCustomer), move(shipments[0].id, asCustomer, OrderStatus.CANCELLED)])

    const { body } = await get(id, asCustomer).expect(200)
    expect(body).toMatchObject({ paymentStatus: 'PAID', totalPrice: '14.00' })
    expect(['0.00', '30.00']).toContain(body.refundedTotal)
  })

  it('hides the order of another customer and is closed to other roles', async () => {
    const other = await createOrder(ctx.prisma, {
      customerId: world.pendingCustomer.id,
      supplierId: world.supplier1.id,
      productId: world.productA.id,
      quantity: 1,
      unitPrice: 10,
    })
    await get(other.purchaseId, asCustomer).expect(404)
    await pay(other.purchaseId, asCustomer).expect(404)
    await get(other.purchaseId, asSupplier1).expect(403)
    await pay(other.purchaseId, asAdmin).expect(403)
  })

  describe('GET /api/purchases/:id/invoice', () => {
    const invoice = (id: number, as: string) =>
      request(ctx.server).get(`/api/purchases/${id}/invoice`).set('Authorization', as)

    it('gives the customer and an admin one PDF for the whole order', async () => {
      const id = await checkout()
      for (const as of [asCustomer, asAdmin]) {
        const res = await invoice(id, as).buffer(true).expect(200)
        expect(res.headers['content-type']).toBe('application/pdf')
        expect(res.headers['content-disposition']).toBe('attachment; filename="INV-00001.pdf"')
        expect(res.body.subarray(0, 5).toString()).toBe('%PDF-')
      }
    })

    it('is closed to suppliers and hides the order of another customer', async () => {
      const other = await createOrder(ctx.prisma, {
        customerId: world.pendingCustomer.id,
        supplierId: world.supplier1.id,
        productId: world.productA.id,
        quantity: 1,
        unitPrice: 10,
      })
      await invoice(other.purchaseId, asSupplier1).expect(403)
      await invoice(other.purchaseId, asCustomer).expect(404)
    })

    it('rejects an order cancelled before payment', async () => {
      const id = await checkout()
      const { shipments } = (await get(id, asCustomer).expect(200)).body
      for (const shipment of shipments) await move(shipment.id, asCustomer, OrderStatus.CANCELLED).expect(200)
      await invoice(id, asCustomer).expect(400)
    })
  })
})

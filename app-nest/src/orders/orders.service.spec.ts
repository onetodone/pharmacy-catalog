import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common'
import { Test, TestingModule } from '@nestjs/testing'
import { OrderStatus, PaymentStatus, Role } from '@prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import { AuthUser } from '../common/auth-user'
import { PurchasesService } from '../purchases/purchases.service'
import { OrdersService } from './orders.service'

const admin: AuthUser = { id: 1, login: 'admin', name: 'Admin', email: 'a@x', role: Role.ADMIN, sid: 's-a' }
const supplier1: AuthUser = { id: 10, login: 's1', name: 'S1', email: 's1@x', role: Role.SUPPLIER, sid: 's-1' }
const supplier2: AuthUser = { id: 20, login: 's2', name: 'S2', email: 's2@x', role: Role.SUPPLIER, sid: 's-2' }
const customer: AuthUser = { id: 30, login: 'c1', name: 'C1', email: 'c1@x', role: Role.CUSTOMER, sid: 's-c' }

interface ProductRow {
  id: number
  name: string
  price: number
  quantity: number
  ownerId: number
  archived: boolean
}

const purchase = { id: 7, code: 'ORD-00007', paymentStatus: PaymentStatus.UNPAID, note: '' }

const product = (over: Partial<ProductRow> & { id: number }): ProductRow => ({
  name: `Product ${over.id}`,
  price: 10,
  quantity: 100,
  ownerId: supplier1.id,
  archived: false,
  ...over,
})

describe('OrdersService', () => {
  let service: OrdersService
  let prisma: {
    product: { findMany: jest.Mock; update: jest.Mock; updateMany: jest.Mock }
    purchase: { create: jest.Mock; update: jest.Mock; deleteMany: jest.Mock }
    order: {
      create: jest.Mock
      update: jest.Mock
      findUnique: jest.Mock
      findUniqueOrThrow: jest.Mock
      findMany: jest.Mock
      count: jest.Mock
      delete: jest.Mock
    }
    $transaction: jest.Mock
  }

  let purchases: { pay: jest.Mock; setPaymentStatus: jest.Mock }

  beforeEach(async () => {
    let orderSeq = 100
    prisma = {
      product: {
        findMany: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      purchase: {
        create: jest.fn().mockResolvedValue({ id: 7 }),
        update: jest.fn().mockResolvedValue(purchase),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      order: {
        create: jest.fn(({ data }: any) => Promise.resolve({ id: ++orderSeq, ...data })),
        update: jest.fn(({ data }: any) => Promise.resolve({ id: orderSeq, purchase, ...data })),
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(() => prisma.order.findUnique()),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        delete: jest.fn().mockResolvedValue({}),
      },
      // Supports both call styles: `$transaction(cb)` and `$transaction([...])`.
      $transaction: jest.fn((arg: any) => (Array.isArray(arg) ? Promise.all(arg) : arg(prisma))),
    }

    purchases = { pay: jest.fn(), setPaymentStatus: jest.fn() }

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrdersService,
        { provide: PrismaService, useValue: prisma },
        { provide: PurchasesService, useValue: purchases },
      ],
    }).compile()

    service = module.get(OrdersService)
    delete process.env.MIN_ORDER_TOTAL
  })

  afterEach(() => jest.clearAllMocks())

  // ─── checkout ────────────────────────────────────────────────────────────────

  describe('checkout', () => {
    it('creates one purchase with one order per supplier and returns the orders', async () => {
      prisma.product.findMany.mockResolvedValue([
        product({ id: 1, ownerId: supplier1.id, price: 10, quantity: 100 }),
        product({ id: 2, ownerId: supplier1.id, price: 5, quantity: 100 }),
        product({ id: 3, ownerId: supplier2.id, price: 7, quantity: 100 }),
      ])
      const created = [
        { id: 101, purchase },
        { id: 102, purchase },
      ]
      prisma.order.findMany.mockResolvedValue(created)

      const result = await service.checkout(customer, {
        items: [
          { productId: 1, quantity: 2 },
          { productId: 2, quantity: 3 },
          { productId: 3, quantity: 1 },
        ],
      })

      expect(prisma.purchase.create).toHaveBeenCalledTimes(1)
      expect(prisma.purchase.update).toHaveBeenCalledWith({ where: { id: 7 }, data: { code: 'ORD-00007' } })
      expect(prisma.order.create).toHaveBeenCalledTimes(2)
      // supplier1 order total: 10*2 + 5*3 = 35
      expect(prisma.order.create).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          data: expect.objectContaining({
            purchaseId: 7,
            customerId: customer.id,
            supplierId: supplier1.id,
            status: OrderStatus.PENDING,
            totalPrice: 35,
          }),
        }),
      )
      // supplier2 order total: 7*1 = 7
      expect(prisma.order.create).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ data: expect.objectContaining({ supplierId: supplier2.id, totalPrice: 7 }) }),
      )
      expect(prisma.order.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: [101, 102] } } }))
      expect(result.map((order) => order.id)).toEqual([101, 102])
    })

    it('runs the whole checkout inside a single transaction', async () => {
      prisma.product.findMany.mockResolvedValue([product({ id: 1 })])
      await service.checkout(customer, { items: [{ productId: 1, quantity: 1 }] })
      expect(prisma.$transaction).toHaveBeenCalledTimes(1)
      expect(typeof prisma.$transaction.mock.calls[0][0]).toBe('function')
    })

    it('merges duplicate lines for the same product before checking stock', async () => {
      prisma.product.findMany.mockResolvedValue([product({ id: 1, quantity: 5 })])

      await service.checkout(customer, {
        items: [
          { productId: 1, quantity: 2 },
          { productId: 1, quantity: 3 },
        ],
      })

      // 2 + 3 = 5, exactly the stock on hand — one decrement of 5.
      expect(prisma.product.updateMany).toHaveBeenCalledTimes(1)
      expect(prisma.product.updateMany).toHaveBeenCalledWith({
        where: { id: 1, archived: false, quantity: { gte: 5 } },
        data: { quantity: { decrement: 5 } },
      })
    })

    it('rejects when the merged quantity exceeds stock', async () => {
      prisma.product.findMany.mockResolvedValue([product({ id: 1, name: 'Aspirin', quantity: 4 })])

      await expect(
        service.checkout(customer, {
          items: [
            { productId: 1, quantity: 2 },
            { productId: 1, quantity: 3 },
          ],
        }),
      ).rejects.toThrow(/only has 4 left in stock/)
      expect(prisma.$transaction).not.toHaveBeenCalled()
    })

    it('rejects when a product is missing or archived', async () => {
      // Asked for 2 ids, only 1 comes back (the other is archived / deleted).
      prisma.product.findMany.mockResolvedValue([product({ id: 1 })])

      await expect(
        service.checkout(customer, {
          items: [
            { productId: 1, quantity: 1 },
            { productId: 2, quantity: 1 },
          ],
        }),
      ).rejects.toThrow(/no longer available/)
    })

    it('rejects when the stock is gone by the time it is reserved', async () => {
      prisma.product.findMany.mockResolvedValue([product({ id: 1, name: 'Aspirin' })])
      prisma.product.updateMany.mockResolvedValue({ count: 0 })

      await expect(service.checkout(customer, { items: [{ productId: 1, quantity: 1 }] })).rejects.toThrow(
        /"Aspirin" is no longer available/,
      )
      expect(prisma.purchase.create).not.toHaveBeenCalled()
    })

    it('enforces MIN_ORDER_TOTAL for each supplier on its own', async () => {
      process.env.MIN_ORDER_TOTAL = '50'
      prisma.product.findMany.mockResolvedValue([
        product({ id: 1, ownerId: supplier1.id, price: 100 }),
        product({ id: 2, name: 'Aspirin', ownerId: supplier2.id, price: 10 }),
      ])

      await expect(
        service.checkout(customer, {
          items: [
            { productId: 1, quantity: 1 },
            { productId: 2, quantity: 1 },
          ],
        }),
      ).rejects.toThrow(/minimum order total is \$50\.00 .*: Aspirin$/)
      expect(prisma.$transaction).not.toHaveBeenCalled()
    })

    it('enforces MIN_ORDER_TOTAL', async () => {
      process.env.MIN_ORDER_TOTAL = '50'
      prisma.product.findMany.mockResolvedValue([product({ id: 1, price: 10, quantity: 100 })])

      await expect(service.checkout(customer, { items: [{ productId: 1, quantity: 2 }] })).rejects.toThrow(
        /minimum order total is \$50\.00/,
      )
      expect(prisma.$transaction).not.toHaveBeenCalled()
    })

    it('decrements stock for every ordered line', async () => {
      prisma.product.findMany.mockResolvedValue([
        product({ id: 1, ownerId: supplier1.id }),
        product({ id: 2, ownerId: supplier2.id }),
      ])

      await service.checkout(customer, {
        items: [
          { productId: 1, quantity: 4 },
          { productId: 2, quantity: 6 },
        ],
      })

      expect(prisma.product.updateMany).toHaveBeenCalledWith({
        where: { id: 1, archived: false, quantity: { gte: 4 } },
        data: { quantity: { decrement: 4 } },
      })
      expect(prisma.product.updateMany).toHaveBeenCalledWith({
        where: { id: 2, archived: false, quantity: { gte: 6 } },
        data: { quantity: { decrement: 6 } },
      })
    })

    it('rewrites the placeholder code into the SSS-NNNNN form', async () => {
      prisma.product.findMany.mockResolvedValue([product({ id: 1, ownerId: supplier2.id })])
      prisma.order.create.mockResolvedValueOnce({ id: 42 })

      await service.checkout(customer, { items: [{ productId: 1, quantity: 1 }] })

      expect(prisma.order.update).toHaveBeenCalledWith({
        where: { id: 42 },
        data: { code: '020-00042' },
      })
    })
  })

  // ─── updateStatus ────────────────────────────────────────────────────────────

  describe('updateStatus', () => {
    const orderRow = (
      over: Partial<{ status: OrderStatus; refundedAt: Date; items: { productId: number; quantity: number }[] }>,
    ) => ({
      id: 1,
      purchaseId: 7,
      customerId: customer.id,
      supplierId: supplier1.id,
      status: OrderStatus.PENDING,
      refundedAt: null,
      items: [{ productId: 5, quantity: 3, product: product({ id: 5 }) }],
      ...over,
    })

    it('404s when the order does not exist', async () => {
      prisma.order.findUnique.mockResolvedValue(null)
      await expect(service.updateStatus(admin, 1, OrderStatus.PROCESSING)).rejects.toThrow(NotFoundException)
    })

    it('404s (not 403) when the caller is not allowed to see the order', async () => {
      prisma.order.findUnique.mockResolvedValue(orderRow({ status: OrderStatus.PENDING }))
      await expect(service.updateStatus(supplier2, 1, OrderStatus.PROCESSING)).rejects.toThrow(NotFoundException)
    })

    it('forbids a transition the role/state machine disallows', async () => {
      prisma.order.findUnique.mockResolvedValue(orderRow({ status: OrderStatus.PENDING }))
      // A customer cannot push an order to PROCESSING.
      await expect(service.updateStatus(customer, 1, OrderStatus.PROCESSING)).rejects.toThrow(ForbiddenException)
    })

    it('restocks every item when an order is CANCELLED', async () => {
      prisma.order.findUnique.mockResolvedValue(
        orderRow({
          status: OrderStatus.PENDING,
          items: [
            { productId: 5, quantity: 3 },
            { productId: 6, quantity: 2 },
          ],
        }),
      )
      prisma.order.update.mockResolvedValue({ id: 1, purchase, status: OrderStatus.CANCELLED })

      await service.updateStatus(supplier1, 1, OrderStatus.CANCELLED)

      expect(prisma.product.update).toHaveBeenCalledWith({
        where: { id: 5 },
        data: { quantity: { increment: 3 } },
      })
      expect(prisma.product.update).toHaveBeenCalledWith({
        where: { id: 6 },
        data: { quantity: { increment: 2 } },
      })
      expect(prisma.order.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 1 }, data: { status: OrderStatus.CANCELLED, refundedAt: null } }),
      )
    })

    it('records a refund when an order of a paid purchase is cancelled', async () => {
      prisma.order.findUnique.mockResolvedValue(orderRow({}))
      prisma.purchase.update.mockResolvedValue({ ...purchase, paymentStatus: PaymentStatus.PAID })

      await service.updateStatus(customer, 1, OrderStatus.CANCELLED)

      expect(prisma.order.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: OrderStatus.CANCELLED, refundedAt: expect.any(Date) } }),
      )
    })

    it('takes the stock again and withdraws the refund when an admin reopens an order', async () => {
      prisma.order.findUnique.mockResolvedValue(orderRow({ status: OrderStatus.CANCELLED, refundedAt: new Date() }))
      prisma.purchase.update.mockResolvedValue({ ...purchase, paymentStatus: PaymentStatus.PAID })

      await service.updateStatus(admin, 1, OrderStatus.PENDING)

      expect(prisma.product.updateMany).toHaveBeenCalledWith({
        where: { id: 5, archived: false, quantity: { gte: 3 } },
        data: { quantity: { decrement: 3 } },
      })
      expect(prisma.order.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: OrderStatus.PENDING, refundedAt: null } }),
      )
    })

    it('does not reopen an order that was cancelled before the purchase was paid', async () => {
      prisma.order.findUnique.mockResolvedValue(orderRow({ status: OrderStatus.CANCELLED }))
      prisma.purchase.update.mockResolvedValue({ ...purchase, paymentStatus: PaymentStatus.PAID })

      await expect(service.updateStatus(admin, 1, OrderStatus.PENDING)).rejects.toThrow(BadRequestException)
      expect(prisma.product.updateMany).not.toHaveBeenCalled()
    })

    it.each([
      [customer, /can no longer be cancelled/],
      [supplier1, /Undo the payout first/],
    ])('refuses to cancel an order paid out to its supplier ($0.role)', async (user, message) => {
      prisma.order.findUnique.mockResolvedValue({ ...orderRow({}), paidOutAt: new Date() })
      await expect(service.updateStatus(user, 1, OrderStatus.CANCELLED)).rejects.toThrow(message)
      expect(prisma.product.update).not.toHaveBeenCalled()
    })

    it('checks the transition against the status read under the lock', async () => {
      prisma.order.findUnique.mockResolvedValue(orderRow({}))
      prisma.order.findUniqueOrThrow.mockResolvedValue(orderRow({ status: OrderStatus.CANCELLED }))

      await expect(service.updateStatus(customer, 1, OrderStatus.CANCELLED)).rejects.toThrow(ForbiddenException)
      expect(prisma.product.update).not.toHaveBeenCalled()
    })

    it('does NOT touch stock on a non-cancel transition', async () => {
      prisma.order.findUnique.mockResolvedValue(orderRow({ status: OrderStatus.PENDING }))
      prisma.order.update.mockResolvedValue({ id: 1, purchase, status: OrderStatus.PROCESSING })

      await service.updateStatus(supplier1, 1, OrderStatus.PROCESSING)

      expect(prisma.product.update).not.toHaveBeenCalled()
    })

    it('runs the status change (and any restock) in a transaction', async () => {
      prisma.order.findUnique.mockResolvedValue(orderRow({ status: OrderStatus.PENDING }))
      prisma.order.update.mockResolvedValue({ id: 1, purchase })
      await service.updateStatus(admin, 1, OrderStatus.PROCESSING)
      expect(prisma.$transaction).toHaveBeenCalledTimes(1)
    })
  })

  // ─── payment (delegated to the purchase) ─────────────────────────────────────

  describe('payment', () => {
    const row = { id: 1, purchaseId: 7, customerId: customer.id, supplierId: supplier1.id, purchase }

    it('sets the payment status of the whole purchase', async () => {
      prisma.order.findUnique.mockResolvedValue(row)
      await service.updatePaymentStatus(admin, 1, PaymentStatus.PAID)
      expect(purchases.setPaymentStatus).toHaveBeenCalledWith(7, PaymentStatus.PAID)
    })

    it('pays the whole purchase', async () => {
      prisma.order.findUnique.mockResolvedValue(row)
      await service.pay(customer, 1)
      expect(purchases.pay).toHaveBeenCalledWith(customer, 7)
    })

    it("404s on another customer's order", async () => {
      prisma.order.findUnique.mockResolvedValue({ ...row, customerId: 31 })
      await expect(service.pay(customer, 1)).rejects.toThrow(NotFoundException)
      expect(purchases.pay).not.toHaveBeenCalled()
    })
  })

  // ─── getOne / list / remove ──────────────────────────────────────────────────

  describe('getOne', () => {
    it('404s when the order is not visible to the caller', async () => {
      prisma.order.findUnique.mockResolvedValue({ id: 1, customerId: customer.id, supplierId: supplier1.id })
      await expect(service.getOne(supplier2, 1)).rejects.toThrow(NotFoundException)
    })

    const order = {
      id: 1,
      purchaseId: 7,
      purchase,
      customerId: customer.id,
      supplierId: supplier1.id,
      supplier: { id: supplier1.id, name: 'S1', email: 's1@x' },
    }

    it('returns the order to its customer without the supplier', async () => {
      prisma.order.findUnique.mockResolvedValue(order)
      const result = await service.getOne(customer, 1)
      expect(result).toMatchObject({ paymentStatus: PaymentStatus.UNPAID, purchase: { id: 7, code: 'ORD-00007' } })
      expect(result).not.toHaveProperty('supplier')
      expect(result).not.toHaveProperty('supplierId')
    })

    it('returns the order to its supplier without the purchase', async () => {
      prisma.order.findUnique.mockResolvedValue(order)
      const result = await service.getOne(supplier1, 1)
      expect(result).toMatchObject({ paymentStatus: PaymentStatus.UNPAID, supplier: order.supplier })
      expect(result).not.toHaveProperty('purchase')
      expect(result).not.toHaveProperty('purchaseId')
    })

    it('returns both to an admin', async () => {
      prisma.order.findUnique.mockResolvedValue(order)
      await expect(service.getOne(admin, 1)).resolves.toMatchObject({
        supplier: order.supplier,
        purchase: { id: 7, code: 'ORD-00007' },
      })
    })
  })

  describe('list', () => {
    const listDto = { page: 1, pageSize: 20 } as Parameters<OrdersService['list']>[1]

    it('scopes a supplier to orders they fulfil', async () => {
      await service.list(supplier1, listDto)
      expect(prisma.order.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { supplierId: supplier1.id } }),
      )
    })

    it('scopes a customer to their own orders', async () => {
      await service.list(customer, listDto)
      expect(prisma.order.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { customerId: customer.id } }),
      )
    })

    it('does not scope an admin, but forwards status / payment / search filters', async () => {
      await service.list(admin, {
        ...listDto,
        status: OrderStatus.SHIPPED,
        paymentStatus: PaymentStatus.PAID,
        search: '020-',
      } as Parameters<OrdersService['list']>[1])

      expect(prisma.order.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            status: OrderStatus.SHIPPED,
            purchase: { paymentStatus: PaymentStatus.PAID },
            OR: [
              { code: { contains: '020-', mode: 'insensitive' } },
              { purchase: { code: { contains: '020-', mode: 'insensitive' } } },
            ],
          },
        }),
      )
    })

    it('returns a paginated envelope', async () => {
      prisma.order.findMany.mockResolvedValue([{ id: 1, purchase }])
      prisma.order.count.mockResolvedValue(1)
      const result = await service.list(admin, listDto)
      expect(result).toMatchObject({ data: [{ id: 1 }], total: 1, page: 1, pageSize: 20, pageCount: 1 })
    })
  })

  describe('remove', () => {
    it('404s when the order does not exist', async () => {
      prisma.order.findUnique.mockResolvedValue(null)
      await expect(service.remove(admin, 1)).rejects.toThrow(NotFoundException)
    })

    it('deletes an existing order', async () => {
      prisma.order.findUnique.mockResolvedValue({ id: 1, purchaseId: 7, paidOutAt: null })
      await expect(service.remove(admin, 1)).resolves.toEqual({ ok: true })
      expect(prisma.order.delete).toHaveBeenCalledWith({ where: { id: 1 } })
      expect(prisma.purchase.deleteMany).toHaveBeenCalledWith({ where: { id: 7, orders: { none: {} } } })
    })
  })
})

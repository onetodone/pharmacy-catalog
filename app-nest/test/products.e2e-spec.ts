import request from 'supertest'
import { bearerFor, createE2EApp, E2EContext, resetDatabase } from './utils/e2e-app'
import { seedWorld, SeededWorld } from './utils/fixtures'

describe('Products (e2e)', () => {
  let ctx: E2EContext
  let world: SeededWorld

  beforeAll(async () => {
    ctx = await createE2EApp()
    await resetDatabase(ctx.prisma)
    world = await seedWorld(ctx.prisma)
  })

  afterAll(async () => {
    await ctx.app.close()
  })

  const get = async (path: string, login: string) => {
    const bearer = await bearerFor(ctx, login)
    const res = await request(ctx.server).get(path).set('Authorization', bearer).expect(200)
    return res.body
  }

  it('hides the supplier from customers in the list and the detail', async () => {
    const list = await get('/api/products', 'customer1')
    expect(list.data).toHaveLength(3)
    const detail = await get(`/api/products/${world.productA.id}`, 'customer1')
    for (const product of [...list.data, detail]) {
      expect(product).not.toHaveProperty('owner')
      expect(product).not.toHaveProperty('ownerId')
    }
  })

  it('keeps the supplier for an admin', async () => {
    const detail = await get(`/api/products/${world.productA.id}`, 'admin')
    expect(detail.owner.id).toBe(world.supplier1.id)
  })

  it('filters products that are low on stock', async () => {
    const list = await get('/api/products?lowStock=true', 'supplier1')
    expect(list.data.map((p: { id: number }) => p.id)).toEqual([world.productLowStock.id])

    const other = await get('/api/products?lowStock=true', 'supplier2')
    expect(other.total).toBe(0)
  })
})

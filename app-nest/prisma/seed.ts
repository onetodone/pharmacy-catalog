import { randomUUID } from 'node:crypto'
import { OrderStatus, PaymentStatus, PrismaClient, Product, Role } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import * as dotenv from 'dotenv'
import * as bcrypt from 'bcryptjs'

dotenv.config()

const prisma = new PrismaClient({ adapter: new PrismaPg(process.env.DATABASE_URL as string) })

const PASSWORD = '11111111'

async function main() {
  const passwordHash = await bcrypt.hash(PASSWORD, 10)

  // --- Users ---------------------------------------------------------------
  const admin = await prisma.user.upsert({
    where: { login: 'admin' },
    update: {},
    create: {
      login: 'admin',
      email: 'admin@pharmacy.test',
      name: 'Platform Admin',
      passwordHash,
      role: Role.ADMIN,
      approved: true,
    },
  })

  const supplier1 = await prisma.user.upsert({
    where: { login: 'supplier1' },
    update: {},
    create: {
      login: 'supplier1',
      email: 'supplier1@pharmacy.test',
      name: 'Nordic Pharma Distribution',
      passwordHash,
      role: Role.SUPPLIER,
      approved: true,
    },
  })

  const supplier2 = await prisma.user.upsert({
    where: { login: 'supplier2' },
    update: {},
    create: {
      login: 'supplier2',
      email: 'supplier2@pharmacy.test',
      name: 'MediSource Wholesale',
      passwordHash,
      role: Role.SUPPLIER,
      approved: true,
    },
  })

  const customer1 = await prisma.user.upsert({
    where: { login: 'customer1' },
    update: {},
    create: {
      login: 'customer1',
      email: 'customer1@pharmacy.test',
      name: 'Downtown Pharmacy LLC',
      passwordHash,
      role: Role.CUSTOMER,
      approved: true,
      phone: '+1 555 100 2000',
      taxId: 'TAX-100200',
      managerName: 'Alice Reed',
      address: '14 Market Street, Springfield',
    },
  })

  await prisma.user.upsert({
    where: { login: 'customer2' },
    update: {},
    create: {
      login: 'customer2',
      email: 'customer2@pharmacy.test',
      name: 'Green Valley Drugstore',
      passwordHash,
      role: Role.CUSTOMER,
      approved: true,
      phone: '+1 555 300 4000',
      taxId: 'TAX-300400',
      managerName: 'Bob Carter',
      address: '9 Valley Road, Greenfield',
    },
  })

  await prisma.user.upsert({
    where: { login: 'customer3' },
    update: {},
    create: {
      login: 'customer3',
      email: 'customer3@pharmacy.test',
      name: 'Harbor Health Pharmacy',
      passwordHash,
      role: Role.CUSTOMER,
      approved: false, // left pending on purpose to demo the approval flow
      phone: '+1 555 500 6000',
      taxId: 'TAX-500600',
      managerName: 'Carol Nguyen',
      address: '2 Harbor Ave, Portside',
    },
  })

  // --- Categories & manufacturers ----------------------------------------
  const categoryNames = [
    'Analgesics',
    'Antibiotics',
    'Vitamins & Supplements',
    'Cardiovascular',
    'Dermatology',
    'Allergy',
    'First Aid',
  ] as const
  const manufacturerNames = ['Bayer', 'Pfizer', 'Novartis', 'Sandoz', 'Teva', 'GlaxoSmithKline']

  const categoryIds = new Map(
    (
      await Promise.all(
        categoryNames.map((name) => prisma.category.upsert({ where: { name }, update: {}, create: { name } })),
      )
    ).map((c) => [c.name, c.id]),
  )
  const manufacturers = await Promise.all(
    manufacturerNames.map((name) => prisma.manufacturer.upsert({ where: { name }, update: {}, create: { name } })),
  )

  // --- Products ---------------------------------------------------------
  const pick = <T>(arr: T[], i: number) => arr[i % arr.length]
  const productSpecs: Array<{ name: string; category: (typeof categoryNames)[number]; price: number; qty: number }> = [
    { name: 'Ibuprofen 200mg (100 tabs)', category: 'Analgesics', price: 8.5, qty: 320 },
    { name: 'Paracetamol 500mg (50 tabs)', category: 'Analgesics', price: 5.2, qty: 540 },
    { name: 'Amoxicillin 500mg (21 caps)', category: 'Antibiotics', price: 14.9, qty: 120 },
    { name: 'Azithromycin 250mg (6 tabs)', category: 'Antibiotics', price: 19.75, qty: 0 },
    { name: 'Vitamin D3 2000IU (90 caps)', category: 'Vitamins & Supplements', price: 11.3, qty: 260 },
    { name: 'Vitamin C 1000mg (60 tabs)', category: 'Vitamins & Supplements', price: 9.1, qty: 400 },
    { name: 'Omega-3 Fish Oil (120 caps)', category: 'Vitamins & Supplements', price: 17.4, qty: 150 },
    { name: 'Atorvastatin 20mg (30 tabs)', category: 'Cardiovascular', price: 22.6, qty: 90 },
    { name: 'Amlodipine 5mg (30 tabs)', category: 'Cardiovascular', price: 12.0, qty: 110 },
    { name: 'Hydrocortisone Cream 1% (30g)', category: 'Dermatology', price: 6.75, qty: 210 },
    { name: 'Antiseptic Wound Spray (100ml)', category: 'First Aid', price: 7.9, qty: 175 },
    { name: 'Adhesive Bandages (Box of 100)', category: 'First Aid', price: 4.25, qty: 600 },
    { name: 'Aspirin 100mg (100 tabs)', category: 'Analgesics', price: 6.4, qty: 380 },
    { name: 'Cephalexin 500mg (20 caps)', category: 'Antibiotics', price: 16.2, qty: 60 },
    { name: 'Magnesium Citrate (100 tabs)', category: 'Vitamins & Supplements', price: 10.5, qty: 240 },
    { name: 'Metoprolol 50mg (30 tabs)', category: 'Cardiovascular', price: 13.8, qty: 0 },
    { name: 'Salicylic Acid Gel 2% (40g)', category: 'Dermatology', price: 8.95, qty: 130 },
    { name: 'Sterile Gauze Pads (25 pack)', category: 'First Aid', price: 5.6, qty: 300 },
    { name: 'Loratadine 10mg (30 tabs)', category: 'Allergy', price: 7.15, qty: 260 },
    { name: 'Ciprofloxacin 500mg (14 tabs)', category: 'Antibiotics', price: 18.4, qty: 75 },
    { name: 'Zinc 50mg (100 tabs)', category: 'Vitamins & Supplements', price: 8.2, qty: 190 },
    { name: 'Losartan 50mg (30 tabs)', category: 'Cardiovascular', price: 15.5, qty: 95 },
    { name: 'Calamine Lotion (120ml)', category: 'Dermatology', price: 5.95, qty: 160 },
    { name: 'Instant Cold Pack (10 pack)', category: 'First Aid', price: 9.4, qty: 140 },
  ]

  const existingProducts = await prisma.product.count()
  const products: Product[] = []
  if (existingProducts === 0) {
    for (let i = 0; i < productSpecs.length; i++) {
      const spec = productSpecs[i]
      const owner = i % 2 === 0 ? supplier1 : supplier2
      products.push(
        await prisma.product.create({
          data: {
            name: spec.name,
            code: `SKU-${String(1000 + i)}`,
            price: spec.price,
            quantity: spec.qty,
            description: `${spec.name}. Wholesale pharmacy stock supplied by ${owner.name}.`,
            categoryId: categoryIds.get(spec.category)!,
            manufacturerId: pick(manufacturers, i).id,
            ownerId: owner.id,
          },
        }),
      )
    }
  } else {
    products.push(...(await prisma.product.findMany()))
  }

  // --- Posts ----------------------------------------------------------
  if ((await prisma.post.count()) === 0) {
    await prisma.post.createMany({
      data: [
        {
          title: 'Welcome to the new ordering portal',
          content:
            'We have moved to a new platform. Browse the catalog, add items to your cart and place one order for everything you need. Your account manager will follow up on delivery.',
          authorId: admin.id,
        },
        {
          title: 'Holiday delivery schedule',
          content:
            'Orders placed before noon on Fridays ship the same day. During public holidays, please allow one extra business day.',
          authorId: admin.id,
        },
        {
          title: 'New suppliers onboarded',
          content:
            'Nordic Pharma Distribution and MediSource Wholesale have expanded their catalogs with additional first-aid and cardiovascular lines.',
          authorId: admin.id,
        },
      ],
    })
  }

  // --- Sample orders ------------------------------------------------
  if ((await prisma.order.count()) === 0) {
    const s1Products = products.filter((p) => p.ownerId === supplier1.id).slice(0, 2)
    const s2Products = products.filter((p) => p.ownerId === supplier2.id).slice(0, 2)

    const mkItems = (rows: typeof products, qty: number) =>
      rows.map((p) => ({
        productId: p.id,
        quantity: qty,
        price: Number(p.price),
        totalPrice: Number((Number(p.price) * qty).toFixed(2)),
      }))

    const createPurchase = async (
      paymentStatus: PaymentStatus,
      note: string,
      parts: { supplierId: number; status: OrderStatus; paidOutAt?: Date; items: ReturnType<typeof mkItems> }[],
    ) => {
      const purchase = await prisma.purchase.create({
        data: { code: randomUUID(), customerId: customer1.id, paymentStatus, note },
      })
      await prisma.purchase.update({
        where: { id: purchase.id },
        data: { code: `ORD-${String(purchase.id).padStart(5, '0')}` },
      })
      for (const { supplierId, status, paidOutAt, items } of parts) {
        const order = await prisma.order.create({
          data: {
            code: randomUUID(),
            purchaseId: purchase.id,
            customerId: customer1.id,
            supplierId,
            status,
            paidOutAt,
            totalPrice: Number(items.reduce((s, i) => s + i.totalPrice, 0).toFixed(2)),
            items: { create: items },
          },
        })
        await prisma.order.update({
          where: { id: order.id },
          data: { code: `${String(supplierId).padStart(3, '0')}-${String(order.id).padStart(5, '0')}` },
        })
      }
    }

    await createPurchase(PaymentStatus.PAID, 'Please deliver to the back entrance.', [
      { supplierId: supplier1.id, status: OrderStatus.SHIPPED, paidOutAt: new Date(), items: mkItems(s1Products, 10) },
      { supplierId: supplier2.id, status: OrderStatus.PROCESSING, items: mkItems(s2Products, 5) },
    ])
    await createPurchase(PaymentStatus.UNPAID, '', [
      { supplierId: supplier2.id, status: OrderStatus.PENDING, items: mkItems(s2Products, 2) },
    ])
  }

  console.log('Seed complete. Logins (password "11111111"):')

  console.log('  admin / supplier1 / supplier2 / customer1 / customer2 / customer3 (pending)')
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err) => {
    console.error(err)
    await prisma.$disconnect()
    process.exit(1)
  })

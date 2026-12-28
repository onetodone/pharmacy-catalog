import { inflateSync } from 'node:zlib'
import { OrderStatus, PaymentStatus, Prisma } from '@prisma/client'
import { ConfigService } from '@nestjs/config'
import { resolveCompany } from './company'
import { buildInvoice, InvoicePurchase } from './invoice-data'
import { renderInvoicePdf } from './invoice-pdf'

const seller = resolveCompany(new ConfigService({}))

const order = (price: string, quantity: number, over: Partial<InvoicePurchase['orders'][number]> = {}) => ({
  status: OrderStatus.PENDING,
  refundedAt: null,
  items: [
    {
      quantity,
      price: new Prisma.Decimal(price),
      totalPrice: new Prisma.Decimal(price).times(quantity),
      product: { name: `Product ${price}`, code: `SKU-${price}` },
    },
  ],
  ...over,
})

const purchase = (over: Partial<InvoicePurchase>): InvoicePurchase => ({
  id: 42,
  code: 'ORD-00042',
  customerId: 1,
  paymentStatus: PaymentStatus.UNPAID,
  note: '',
  createdAt: new Date('2026-12-28T10:00:00Z'),
  updatedAt: new Date('2026-12-28T10:00:00Z'),
  customer: { name: 'Аптека №1', managerName: null, address: null, taxId: null, email: 'c@x' },
  orders: [order('0.10', 3), order('20.00', 1)],
  ...over,
})

describe('buildInvoice', () => {
  it('bills every order of the purchase on one invoice', () => {
    expect(buildInvoice(purchase({}), seller)).toMatchObject({
      number: 'INV-00042',
      orderCode: 'ORD-00042',
      lines: [
        { quantity: 3, price: '0.10', total: '0.30' },
        { quantity: 1, price: '20.00', total: '20.00' },
      ],
      total: '20.30',
      paid: false,
      amountDue: '20.30',
    })
  })

  it('deducts orders cancelled after the payment', () => {
    const refunded = order('20.00', 1, { status: OrderStatus.CANCELLED, refundedAt: new Date() })
    const invoice = buildInvoice(
      purchase({ paymentStatus: PaymentStatus.PAID, orders: [order('5.00', 1), refunded] }),
      seller,
    )
    expect(invoice).toMatchObject({
      subtotal: '25.00',
      refunded: '20.00',
      total: '5.00',
      paid: true,
      amountDue: '0.00',
    })
    expect(invoice?.lines.map((line) => line.refunded)).toEqual([false, true])
  })

  it('leaves out orders cancelled before the payment, and bills nothing when none is left', () => {
    const cancelled = order('20.00', 1, { status: OrderStatus.CANCELLED })
    expect(buildInvoice(purchase({ orders: [order('5.00', 1), cancelled] }), seller)).toMatchObject({
      lines: [{ total: '5.00' }],
      total: '5.00',
      refunded: '0.00',
    })
    expect(buildInvoice(purchase({ orders: [cancelled] }), seller)).toBeNull()
  })
})

describe('resolveCompany', () => {
  it('prefers configured values and treats empty ones as unset', () => {
    const company = resolveCompany(new ConfigService({ COMPANY_NAME: 'Acme', COMPANY_TAX_ID: ' ' }))
    expect(company).toEqual({ ...seller, name: 'Acme' })
  })
})

describe('renderInvoicePdf', () => {
  it.each([
    [1, 1],
    [60, 3],
  ])('renders %i lines on %i page(s)', async (lines, pages) => {
    const invoice = buildInvoice(purchase({ orders: Array.from({ length: lines }, () => order('1.00', 1)) }), seller)!
    const pdf = await renderInvoicePdf(invoice)
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
    expect(pdf.toString('latin1')).toContain(`/Count ${pages}\n`)
  })

  it('prints product names that wrap in full', async () => {
    const names = ['Cardiomagnyl 150 mg, 100 tablets', 'Magnesium Sulfate 25% 5 ml solution for injection, 10 ampoules']
    const invoice = buildInvoice(purchase({ orders: names.map(() => order('1.00', 1)) }), seller)!
    invoice.lines.forEach((line, i) => Object.assign(line, { name: names[i], code: '504388' }))
    const pdf = await renderInvoicePdf(invoice)

    // A cut-off text ends with an ellipsis, which then shows up in the character map of the font.
    const characterMaps = inflateStreams(pdf).filter((stream) => stream.includes('begincmap'))
    expect(characterMaps.length).toBeGreaterThan(0)
    expect(characterMaps.join()).not.toMatch(/<2026>/i)
  })
})

function inflateStreams(pdf: Buffer): string[] {
  const streams: string[] = []
  for (let start = pdf.indexOf('stream\n'); start !== -1; start = pdf.indexOf('\nstream\n', start + 1)) {
    const from = pdf.indexOf('\n', start + 1) + 1
    try {
      streams.push(inflateSync(pdf.subarray(from, pdf.indexOf('\nendstream', from))).toString('latin1'))
    } catch {
      // Not a compressed stream.
    }
  }
  return streams
}

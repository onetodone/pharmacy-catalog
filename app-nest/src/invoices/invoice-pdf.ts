import PDFDocument from 'pdfkit'
import { Invoice } from './invoice-data'

// The standard PDF fonts cover Latin text only; names and addresses may need more.
const REGULAR = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf')
const BOLD = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf')

const MARGIN = 50
const TEXT = '#111827'
const MUTED = '#6b7280'
const LINE = '#e5e7eb'
const ACCENT = '#2f80ed'
const PAID = '#059669'

const money = (value: string) => `$${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2 })}`
const date = (value: Date) => value.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })

export async function renderInvoicePdf(invoice: Invoice): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: MARGIN,
    bufferPages: true,
    info: { Title: `Invoice ${invoice.number}`, Author: invoice.seller.name, CreationDate: invoice.issuedAt },
  })
  const chunks: Buffer[] = []
  const finished = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
  })
  doc.registerFont('regular', REGULAR)
  doc.registerFont('bold', BOLD)

  drawHeader(doc, invoice)
  drawParties(doc, invoice)
  drawLines(doc, invoice)
  drawTotals(doc, invoice)
  drawFooters(doc, invoice)

  doc.end()
  return finished
}

const contentWidth = (doc: PDFKit.PDFDocument) => doc.page.width - 2 * MARGIN

function drawHeader(doc: PDFKit.PDFDocument, invoice: Invoice) {
  const half = contentWidth(doc) / 2
  doc
    .font('bold')
    .fontSize(15)
    .fillColor(ACCENT)
    .text(invoice.seller.name, MARGIN, MARGIN, { width: half - 10 })
  doc
    .fontSize(22)
    .fillColor(TEXT)
    .text('INVOICE', MARGIN + half, MARGIN - 4, { width: half, align: 'right' })
  doc
    .font('regular')
    .fontSize(9)
    .fillColor(MUTED)
    .text(
      [`Invoice ${invoice.number}`, `Order ${invoice.orderCode}`, date(invoice.issuedAt)].join('\n'),
      MARGIN + half,
      MARGIN + 28,
      { width: half, align: 'right', lineGap: 3 },
    )
  doc.y = MARGIN + 95
}

function drawParties(doc: PDFKit.PDFDocument, { seller, customer }: Invoice) {
  const top = doc.y
  const half = contentWidth(doc) / 2
  const party = (x: number, title: string, name: string, details: (string | null)[]) => {
    const options = { width: half - 20, lineGap: 3 }
    doc.font('regular').fontSize(8).fillColor(MUTED).text(title, x, top, options)
    doc.font('bold').fontSize(10).fillColor(TEXT).text(name, options)
    doc.font('regular').fontSize(9).text(details.filter(Boolean).join('\n'), options)
    return doc.y
  }
  const bottom = Math.max(
    party(MARGIN, 'FROM', seller.name, [seller.address, `Tax ID ${seller.taxId}`, seller.email]),
    party(MARGIN + half, 'BILL TO', customer.name, [
      customer.managerName,
      customer.address,
      customer.taxId && `Tax ID ${customer.taxId}`,
      customer.email,
    ]),
  )
  doc.x = MARGIN
  doc.y = bottom + 24
}

/**
 * Draws the table by hand: `doc.table()` measures a wrapped cell wider than it
 * draws it, which can cut off the end of a long product name.
 */
function drawLines(doc: PDFKit.PDFDocument, { lines }: Invoice) {
  const cellPadding = 4
  const rowPadding = 7
  const numberWidths = [50, 80, 85]
  const nameWidth = contentWidth(doc) - numberWidths.reduce((sum, width) => sum + width, 0)

  const nameOptions = { width: nameWidth - 2 * cellPadding }
  const rowHeight = (name: string) => doc.heightOfString(name, nameOptions) + 2 * rowPadding

  const drawRow = ([name, ...numbers]: string[], color: string) => {
    const top = doc.y
    const height = rowHeight(name)
    doc.fillColor(color).text(name, MARGIN + cellPadding, top + rowPadding, nameOptions)
    let left = MARGIN + nameWidth
    numbers.forEach((value, i) => {
      doc.text(value, left + cellPadding, top + rowPadding, {
        width: numberWidths[i] - 2 * cellPadding,
        align: 'right',
      })
      left += numberWidths[i]
    })
    doc
      .moveTo(MARGIN, top + height)
      .lineTo(MARGIN + contentWidth(doc), top + height)
      .strokeColor(LINE)
      .stroke()
    doc.x = MARGIN
    doc.y = top + height
  }
  const drawHeadings = () => {
    doc.font('bold').fontSize(8)
    drawRow(['PRODUCT', 'QTY', 'UNIT PRICE', 'TOTAL'], MUTED)
    doc.font('regular').fontSize(9)
  }

  drawHeadings()
  for (const line of lines) {
    const name = `${line.name} (${line.code})${line.refunded ? ' — refunded' : ''}`
    if (doc.y + rowHeight(name) > doc.page.height - MARGIN) {
      doc.addPage()
      drawHeadings()
    }
    drawRow([name, String(line.quantity), money(line.price), money(line.total)], line.refunded ? MUTED : TEXT)
  }
}

function drawTotals(doc: PDFKit.PDFDocument, invoice: Invoice) {
  const rows: { label: string; value: string; strong?: boolean; color?: string }[] = []
  if (Number(invoice.refunded) > 0) {
    rows.push({ label: 'Subtotal', value: money(invoice.subtotal) })
    rows.push({ label: 'Refunded', value: `-${money(invoice.refunded)}` })
  }
  rows.push({ label: 'Total', value: money(invoice.total), strong: true })
  rows.push(
    invoice.paid
      ? { label: 'Payment', value: 'PAID', color: PAID }
      : { label: 'Amount due', value: money(invoice.amountDue), color: ACCENT },
  )

  const rowHeight = 20
  if (doc.y + rows.length * rowHeight + 40 > doc.page.height - MARGIN) doc.addPage()

  const width = 220
  const left = doc.page.width - MARGIN - width
  let y = doc.y + 14
  for (const { label, value, strong, color } of rows) {
    doc.font(strong || color ? 'bold' : 'regular').fontSize(strong ? 12 : 9)
    doc.fillColor(strong ? TEXT : MUTED).text(label, left, y, { width: width / 2, lineBreak: false })
    doc.fillColor(color ?? TEXT).text(value, left + width / 2, y, { width: width / 2 - 4, align: 'right' })
    y += rowHeight
  }
}

function drawFooters(doc: PDFKit.PDFDocument, { number, seller }: Invoice) {
  const { start, count } = doc.bufferedPageRange()
  for (let page = start; page < start + count; page++) {
    doc.switchToPage(page)
    // The footer sits inside the bottom margin, where text would otherwise open another page.
    doc.page.margins.bottom = 0
    doc
      .font('regular')
      .fontSize(8)
      .fillColor(MUTED)
      .text(`${seller.name} · ${number} · Page ${page - start + 1} of ${count}`, MARGIN, doc.page.height - 35, {
        width: contentWidth(doc),
        align: 'center',
        lineBreak: false,
      })
  }
}

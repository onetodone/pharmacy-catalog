import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Role } from '@prisma/client'
import { AuthUser } from '../common/auth-user'
import { PrismaService } from '../prisma/prisma.service'
import { resolveCompany } from './company'
import { buildInvoice, invoiceInclude } from './invoice-data'
import { renderInvoicePdf } from './invoice-pdf'

@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /** The invoice reflects the purchase as it is now: payment and refunds show up in it. */
  async getPdf(user: AuthUser, purchaseId: number) {
    const purchase = await this.prisma.purchase.findUnique({ where: { id: purchaseId }, include: invoiceInclude })
    if (!purchase || (user.role !== Role.ADMIN && purchase.customerId !== user.id)) {
      throw new NotFoundException('Order not found')
    }
    const invoice = buildInvoice(purchase, resolveCompany(this.config))
    if (!invoice) throw new BadRequestException('This order was cancelled before payment, there is nothing to invoice')

    return { filename: `${invoice.number}.pdf`, content: await renderInvoicePdf(invoice) }
  }
}

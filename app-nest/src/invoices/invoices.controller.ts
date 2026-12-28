import { Controller, Get, Param, ParseIntPipe, StreamableFile } from '@nestjs/common'
import { Role } from '@prisma/client'
import { AuthUser } from '../common/auth-user'
import { CurrentUser } from '../common/decorators/current-user.decorator'
import { Roles } from '../common/decorators/roles.decorator'
import { InvoicesService } from './invoices.service'

@Controller('purchases/:id/invoice')
export class InvoicesController {
  constructor(private readonly service: InvoicesService) {}

  @Roles(Role.ADMIN, Role.CUSTOMER)
  @Get()
  async download(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    const { filename, content } = await this.service.getPdf(user, id)
    return new StreamableFile(content, {
      type: 'application/pdf',
      disposition: `attachment; filename="${filename}"`,
      length: content.length,
    })
  }
}

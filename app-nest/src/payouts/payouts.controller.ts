import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Query } from '@nestjs/common'
import { Role } from '@prisma/client'
import { AuthUser } from '../common/auth-user'
import { CurrentUser } from '../common/decorators/current-user.decorator'
import { Roles } from '../common/decorators/roles.decorator'
import { ListPayoutsDto, PaySupplierDto } from './dto/payout.dto'
import { PayoutsService } from './payouts.service'

@Controller('payouts')
export class PayoutsController {
  constructor(private readonly service: PayoutsService) {}

  @Roles(Role.ADMIN, Role.SUPPLIER)
  @Get()
  list(@CurrentUser() user: AuthUser, @Query() dto: ListPayoutsDto) {
    return this.service.list(user, dto)
  }

  @Roles(Role.ADMIN, Role.SUPPLIER)
  @Get('summary')
  summary(@CurrentUser() user: AuthUser) {
    return this.service.summary(user)
  }

  @Roles(Role.ADMIN)
  @Post('suppliers/:id/pay')
  @HttpCode(200)
  paySupplier(@Param('id', ParseIntPipe) id: number, @Body() dto: PaySupplierDto) {
    return this.service.paySupplier(id, dto.amount)
  }

  @Roles(Role.ADMIN)
  @Post('orders/:id/pay')
  @HttpCode(200)
  payOrder(@Param('id', ParseIntPipe) id: number) {
    return this.service.payOrder(id)
  }

  @Roles(Role.ADMIN)
  @Post('orders/:id/undo')
  @HttpCode(200)
  undoOrder(@Param('id', ParseIntPipe) id: number) {
    return this.service.undoOrder(id)
  }
}

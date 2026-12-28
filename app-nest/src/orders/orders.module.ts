import { Module } from '@nestjs/common'
import { PurchasesModule } from '../purchases/purchases.module'
import { OrdersController } from './orders.controller'
import { OrdersService } from './orders.service'

@Module({
  imports: [PurchasesModule],
  controllers: [OrdersController],
  providers: [OrdersService],
})
export class OrdersModule {}

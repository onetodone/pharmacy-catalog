import { Type } from 'class-transformer'
import { IsIn, IsInt, IsNumber, IsOptional, Min } from 'class-validator'
import { PaginationDto } from '../../common/dto/pagination.dto'

export const PAYOUT_STATUSES = ['DUE', 'PAID'] as const
export type PayoutStatus = (typeof PAYOUT_STATUSES)[number]

export class ListPayoutsDto extends PaginationDto {
  @IsOptional()
  @IsIn(PAYOUT_STATUSES)
  status?: PayoutStatus

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  supplierId?: number
}

export class PaySupplierDto {
  /** The due total the admin saw. */
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount!: number
}

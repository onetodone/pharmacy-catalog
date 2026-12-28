import { IsIn, IsOptional } from 'class-validator'
import { PERIODS, Period } from '../period'

export class SalesStatsDto {
  @IsOptional()
  @IsIn(PERIODS)
  period: Period = '12m'
}

import { Module } from '@nestjs/common';
import { PredictionsService } from './predictions.service';
import { PredictionsController } from './predictions.controller';
import { IdempotencyService } from '../common/utils/idempotency.service';

@Module({
  controllers: [PredictionsController],
  providers: [PredictionsService, IdempotencyService],
  exports: [PredictionsService],
})
export class PredictionsModule {}

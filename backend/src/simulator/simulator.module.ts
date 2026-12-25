import { Module } from '@nestjs/common';
import { PredictionsModule } from '../predictions/predictions.module';
import { SimulatorService } from './simulator.service';

@Module({
  imports: [PredictionsModule],
  providers: [SimulatorService],
  exports: [SimulatorService],
})
export class SimulatorModule {}

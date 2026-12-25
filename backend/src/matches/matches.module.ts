import { Module } from '@nestjs/common';
import { MatchesController } from './matches.controller';
import { MatchesService } from './matches.service';
import { SimulatorModule } from '../simulator/simulator.module';
import { RolesGuard } from '../common/guards/roles.guard';

@Module({
  imports: [SimulatorModule],
  controllers: [MatchesController],
  providers: [MatchesService, RolesGuard],
  exports: [MatchesService],
})
export class MatchesModule {}

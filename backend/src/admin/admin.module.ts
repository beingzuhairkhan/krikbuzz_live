import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AuthModule } from '../auth/auth.module';
import { SimulatorModule } from '../simulator/simulator.module';
import { RolesGuard } from '../common/guards/roles.guard';

@Module({
  imports: [AuthModule, SimulatorModule],
  controllers: [AdminController],
  providers: [RolesGuard],
})
export class AdminModule {}

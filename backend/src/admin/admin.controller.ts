import { Controller, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { SimulatorService } from '../simulator/simulator.service';

@ApiTags('admin')
@ApiBearerAuth()
@Controller('api/admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class AdminController {
  constructor(private readonly simulator: SimulatorService) {}

  @Post('simulator/start')
  @ApiOperation({ summary: 'Admin: start the simulator' })
  startSimulator() {
    return this.simulator.startByAdmin();
  }

  @Post('simulator/stop')
  @ApiOperation({ summary: 'Admin: stop the simulator' })
  stopSimulator() {
    return this.simulator.stopByAdmin();
  }

  @Post('matches/:id/cycle')
  @ApiOperation({ summary: 'Admin: start a new match cycle' })
  startCycle(@Param('id') id: string) {
    return this.simulator.startCycleByAdmin(id);
  }
}

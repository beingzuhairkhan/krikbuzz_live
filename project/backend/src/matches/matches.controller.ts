import {
  Controller,
  Get,
  Param,
  Query,
  UseGuards,
  Post,
  HttpCode,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { MatchesService } from './matches.service';
import { BallsQueryDto } from './matches.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { SimulatorService } from '../simulator/simulator.service';

@ApiTags('matches')
@Controller('api/matches')
export class MatchesController {
  constructor(
    private readonly matches: MatchesService,
    private readonly simulator: SimulatorService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List all matches including the live demo' })
  list(): Promise<unknown> {
    return this.matches.listMatches();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one match snapshot' })
  get(@Param('id') id: string): Promise<unknown> {
    return this.matches.getMatch(id);
  }

  @Get(':id/balls')
  @ApiQuery({ name: 'since', required: false, type: Number })
  @ApiOperation({ summary: 'Replay deliveries strictly after since' })
  balls(@Param('id') id: string, @Query() q: BallsQueryDto): Promise<unknown> {
    const since = q.since ?? 0;
    return this.matches
      .getBalls(id, since)
      .then((balls) => ({ balls }));
  }

  @Get(':id/scorecard')
  @ApiOperation({ summary: 'Full scorecard with per-batter and bowler stats' })
  scorecard(@Param('id') id: string): Promise<unknown> {
    return this.matches.getScorecard(id);
  }

  @Get(':id/commentary')
  @ApiOperation({ summary: 'Recent AI commentary lines' })
  commentary(@Param('id') id: string): Promise<unknown> {
    return this.matches.getCommentary(id);
  }

  @Get(':id/commentary/:seq')
  @ApiOperation({ summary: 'Commentary for one ball' })
  commentaryForSeq(
    @Param('id') id: string,
    @Param('seq') seq: string,
  ): Promise<unknown> {
    return this.matches.getCommentaryForSeq(id, parseInt(seq, 10) || 0);
  }

  @Get(':id/innings-summary')
  @ApiOperation({ summary: 'Latest innings summaries' })
  inningsSummary(@Param('id') id: string): Promise<unknown> {
    return this.matches.getInningsSummary(id);
  }

  @Post(':id/simulate')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @HttpCode(202)
  @ApiOperation({ summary: 'Admin: advance the match by one delivery' })
  simulate(
    @Param('id') id: string,
  ): Promise<unknown> {
    return this.simulator.simulateOneDelivery(id, true);
  }
}

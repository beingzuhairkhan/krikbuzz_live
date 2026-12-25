import { Controller, Get, Param } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { PredictionsService } from '../predictions/predictions.service';

@ApiTags('leaderboard')
@Controller('api/matches/:id/leaderboard')
export class LeaderboardController {
  constructor(private readonly predictions: PredictionsService) {}

  @Get()
  @ApiOperation({ summary: 'Match leaderboard sorted by points' })
  leaderboard(@Param('id') id: string) {
    return this.predictions.getLeaderboard(id);
  }
}

import { Module } from '@nestjs/common';
import { LeaderboardController } from './leaderboard.controller';
import { PredictionsModule } from '../predictions/predictions.module';

@Module({ imports: [PredictionsModule], controllers: [LeaderboardController] })
export class LeaderboardModule {}

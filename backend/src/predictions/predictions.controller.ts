import { Body, Controller, Get, HttpCode, Param, Post, UseGuards, Req } from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
} from '@nestjs/swagger';
import { Request } from 'express';
import { PredictionsService } from './predictions.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PredictionDto } from '../matches/matches.dto';
import { JwtPayload } from '../auth/jwt-payload.interface';

@ApiTags('predictions')
@Controller('api/matches/:id/predictions')
export class PredictionsController {
  constructor(private readonly predictions: PredictionsService) {}

  @Post()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(201)
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'Returns the original prediction for a matching retry.',
  })
  @ApiOperation({ summary: 'Predict the runs bucket for the next over' })
  submit(@Param('id') id: string, @Req() req: Request, @Body() dto: PredictionDto) {
    return this.predictions.submit(
      id,
      req.user as JwtPayload,
      dto,
      req.get('Idempotency-Key'),
    );
  }

  @Get('me')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'My predictions for this match' })
  mine(@Param('id') id: string, @Req() req: Request) {
    return this.predictions.myPredictions(id, req.user as JwtPayload);
  }
}

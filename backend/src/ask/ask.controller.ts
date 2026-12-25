import {
  Body,
  Controller,
  HttpCode,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { GroundingService } from '../ai/grounding.service';
import { AskDto } from '../matches/matches.dto';
import { RateLimitService } from '../common/utils/rate-limit.service';
import { unavailable } from '../common/errors/api.errors';

@ApiTags('ask')
@Controller('api/matches/:id/ask')
export class AskController {
  constructor(
    private readonly grounding: GroundingService,
    private readonly rateLimit: RateLimitService,
  ) {}

  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'Ask a grounded question about this match' })
  async ask(
    @Param('id') id: string,
    @Req() req: Request,
    @Body() dto: AskDto,
  ): Promise<{ answer: string }> {
    const clientIp = req.ip ?? req.socket.remoteAddress;
    if (!clientIp) throw unavailable('Client address unavailable for rate limiting');
    await this.rateLimit.consumeAsk(clientIp);
    const answer = await this.grounding.ask(id, dto.question);
    return { answer };
  }
}

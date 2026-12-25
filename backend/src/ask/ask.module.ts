import { Module } from '@nestjs/common';
import { AskController } from './ask.controller';
import { AiModule } from '../ai/ai.module';
import { RateLimitService } from '../common/utils/rate-limit.service';

@Module({
  imports: [AiModule],
  controllers: [AskController],
  providers: [RateLimitService],
})
export class AskModule {}

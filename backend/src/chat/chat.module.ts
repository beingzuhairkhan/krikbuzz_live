import { Module } from '@nestjs/common';
import { ChatService } from './chat.service';
import { ChatController } from './chat.controller';
import { IdempotencyService } from '../common/utils/idempotency.service';
import { RateLimitService } from '../common/utils/rate-limit.service';
import { AiModule } from '../ai/ai.module';

@Module({
  imports: [AiModule],
  controllers: [ChatController],
  providers: [ChatService, IdempotencyService, RateLimitService],
  exports: [ChatService],
})
export class ChatModule {}

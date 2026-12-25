import { Module } from "@nestjs/common";
import { ChatService } from "./chat.service";
import { ChatController } from "./chat.controller";
import { IdempotencyService } from "../common/utils/idempotency.service";
import { RateLimitService } from "../common/utils/rate-limit.service";
import { AiModule } from "../ai/ai.module";
import { OutboxModule } from "../outbox/outbox.module";
import { RolesGuard } from "../common/guards/roles.guard";

@Module({
  imports: [AiModule, OutboxModule],
  controllers: [ChatController],
  providers: [ChatService, IdempotencyService, RateLimitService, RolesGuard],
  exports: [ChatService],
})
export class ChatModule {}

import { Module } from '@nestjs/common';
import { AiRouterService } from './ai-router.service';
import { GroqProvider } from './providers/groq.provider';
import { GeminiProvider } from './providers/gemini.provider';
import { CommentaryService } from './commentary.service';
import { ModerationService } from './moderation.service';
import { GroundingService } from './grounding.service';
import { InningsSummaryService } from './innings-summary.service';

@Module({
  providers: [GroqProvider, GeminiProvider, AiRouterService, CommentaryService, ModerationService, GroundingService, InningsSummaryService],
  exports: [AiRouterService, CommentaryService, ModerationService, GroundingService, InningsSummaryService],
})
export class AiModule {}

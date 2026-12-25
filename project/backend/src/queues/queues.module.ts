import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { QueuesService } from './queues.service';

@Module({ imports: [AiModule], providers: [QueuesService], exports: [QueuesService] })
export class QueuesModule {}

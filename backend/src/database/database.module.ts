import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import {
  User,
  Match,
  Delivery,
  OverState,
  Prediction,
  LeaderboardEntry,
  ChatMessage,
  Commentary,
  InningsSummary,
  OutboxEvent,
  SimulatorLease,
  IdempotencyRecord,
  UserSchema,
  MatchSchema,
  DeliverySchema,
  OverStateSchema,
  PredictionSchema,
  LeaderboardEntrySchema,
  ChatMessageSchema,
  CommentarySchema,
  InningsSummarySchema,
  OutboxEventSchema,
  SimulatorLeaseSchema,
  IdempotencyRecordSchema,
  registerIndexes,
} from './schemas';

const MONGO_MODELS = MongooseModule.forFeature([
  { name: User.name, schema: UserSchema },
  { name: Match.name, schema: MatchSchema },
  { name: Delivery.name, schema: DeliverySchema },
  { name: OverState.name, schema: OverStateSchema },
  { name: Prediction.name, schema: PredictionSchema },
  { name: LeaderboardEntry.name, schema: LeaderboardEntrySchema },
  { name: ChatMessage.name, schema: ChatMessageSchema },
  { name: Commentary.name, schema: CommentarySchema },
  { name: InningsSummary.name, schema: InningsSummarySchema },
  { name: OutboxEvent.name, schema: OutboxEventSchema },
  { name: SimulatorLease.name, schema: SimulatorLeaseSchema },
  { name: IdempotencyRecord.name, schema: IdempotencyRecordSchema },
]);

@Global()
@Module({
  imports: [
    MongooseModule.forRootAsync({
      useFactory: (config: ConfigService) => {
        registerIndexes();
        return {
          uri: config.getOrThrow<string>('MONGODB_URI'),
          dbName: config.getOrThrow<string>('MONGODB_DB'),
          maxPoolSize: config.getOrThrow<number>('MONGO_MAX_POOL'),
          serverSelectionTimeoutMS: config.getOrThrow<number>(
            'MONGO_SERVER_SELECTION_MS',
          ),
          retryWrites: true,
          retryReads: true,
          w: 'majority',
        };
      },
      inject: [ConfigService],
    }),
    MONGO_MODELS,
  ],
  exports: [MONGO_MODELS],
})
export class DatabaseModule {}

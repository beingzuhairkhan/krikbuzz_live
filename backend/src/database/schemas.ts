import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

// ---------- User ----------
@Schema({ collection: "users", timestamps: true })
export class User {
  @Prop({ required: true }) name!: string;
  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email!: string;
  @Prop({ required: true, select: false }) passwordHash!: string;
  @Prop({ required: true, enum: ["fan", "admin"], default: "fan" })
  role!: "fan" | "admin";
  @Prop({ default: 0 }) points!: number;
}

export type UserDocument = HydratedDocument<User>;

// ---------- Match ----------
@Schema({ collection: "matches", timestamps: true })
export class Match {
  @Prop({ required: true, unique: true }) publicId!: string;
  @Prop({ type: Object, required: true })
  teamA!: { name: string; short: string };
  @Prop({ type: Object, required: true })
  teamB!: { name: string; short: string };
  @Prop({ type: [Object], default: [] })
  rosterA!: { id: string; name: string; role: string }[];
  @Prop({ type: [Object], default: [] })
  rosterB!: { id: string; name: string; role: string }[];
  @Prop({
    required: true,
    enum: ["live", "completed", "scheduled"],
    default: "live",
  })
  status!: string;
  @Prop({ required: true, default: 1 }) cycle!: number;
  @Prop({ required: true, default: 1 }) innings!: number;
  @Prop({ required: true, default: 0 }) over!: number;
  @Prop({ required: true, default: 0 }) lastSeq!: number;
  @Prop({ required: true, default: 0 }) runs!: number;
  @Prop({ required: true, default: 0 }) wickets!: number;
  @Prop({ required: true, default: 0 }) legalBalls!: number;
  @Prop({ type: Object, default: { wide: 0, noball: 0, bye: 0, legbye: 0 } })
  extras!: { wide: number; noball: number; bye: number; legbye: number };
  @Prop({ type: Object, default: null })
  currentBatters!: { striker: string; nonStriker: string } | null;
  @Prop({ type: String, default: null }) currentBowler!: string | null;
  @Prop({ type: Object, default: null })
  scoreSnapshot!: Record<string, unknown> | null;
  @Prop({ required: true, default: 0 }) version!: number;
}

export type MatchDocument = HydratedDocument<Match>;

// ---------- Delivery ----------
@Schema({ collection: "deliveries", timestamps: true })
export class Delivery {
  @Prop({ required: true }) matchId!: string;
  @Prop({ required: true }) seq!: number;
  @Prop({ required: true }) cycle!: number;
  @Prop({ required: true }) innings!: number;
  @Prop({ required: true }) over!: number; // 1-based
  @Prop({ required: true }) ballInOver!: number; // legal-ball position incl. extras slot
  @Prop({ required: true }) batterId!: string;
  @Prop({ required: true }) bowlerId!: string;
  @Prop({ required: true, default: 0 }) runsOffBat!: number;
  @Prop({ type: Object, default: { wide: 0, noball: 0, bye: 0, legbye: 0 } })
  extras!: { wide: number; noball: number; bye: number; legbye: number };
  @Prop({ required: true, default: 0 }) totalRuns!: number;
  @Prop({ required: true, default: true }) legal!: boolean;
  @Prop({ type: Object, default: null })
  wicket!: { playerOut: string; kind: string } | null;
  @Prop({ type: Object }) scoreAfterDelivery!: Record<string, unknown>;
  @Prop({ type: Object, default: null }) seedRoll!: Record<
    string,
    number
  > | null;
  @Prop({ type: Number }) commitTs?: number;
}

export type DeliveryDocument = HydratedDocument<Delivery>;

// ---------- OverState ----------
@Schema({ collection: "overstates", timestamps: true })
export class OverState {
  @Prop({ required: true }) matchId!: string;
  @Prop({ required: true }) cycle!: number;
  @Prop({ required: true }) innings!: number;
  @Prop({ required: true }) over!: number; // 1-based
  @Prop({
    required: true,
    enum: ["open", "locked", "settled"],
    default: "open",
  })
  status!: "open" | "locked" | "settled";
  @Prop({ required: true, default: 0 }) predictionCount!: number;
  @Prop({ type: Number, default: null }) totalRuns!: number | null;
  @Prop({ type: Date, default: null }) settledAt!: Date | null;
}

export type OverStateDocument = HydratedDocument<OverState>;

// ---------- Prediction ----------
@Schema({ collection: "predictions", timestamps: true })
export class Prediction {
  @Prop({ required: true }) matchId!: string;
  @Prop({ required: true }) cycle!: number;
  @Prop({ required: true }) innings!: number;
  @Prop({ required: true }) over!: number; // 1-based
  @Prop({ required: true }) userId!: string;
  @Prop({ required: true, enum: ["0-5", "6-10", "11+"] }) bucket!: string;
  @Prop({ type: Number, default: null }) points!: number | null;
  @Prop({ type: Date, default: null }) settledAt!: Date | null;
}

export type PredictionDocument = HydratedDocument<Prediction>;

// ---------- LeaderboardEntry ----------
@Schema({ collection: "leaderboard", timestamps: true })
export class LeaderboardEntry {
  @Prop({ required: true }) matchId!: string;
  @Prop({ required: true }) userId!: string;
  @Prop({ required: true, default: 0 }) points!: number;
  @Prop({ required: true, default: 0 }) correctBuckets!: number;
  @Prop({ type: Object, default: {} }) user!: { name: string };
}

export type LeaderboardEntryDocument = HydratedDocument<LeaderboardEntry>;

// ---------- ChatMessage ----------
@Schema({ collection: "chats", timestamps: true })
export class ChatMessage {
  @Prop({ required: true }) matchId!: string;
  @Prop({ required: true }) userId!: string;
  @Prop({ required: true }) userName!: string;
  @Prop({ required: true }) text!: string;
  @Prop({ required: true, default: "accepted" }) moderation!: string;
  @Prop({ type: String, default: null }) idempotencyKey!: string | null;
  createdAt!: Date;
  updatedAt!: Date;
}

export type ChatMessageDocument = HydratedDocument<ChatMessage>;

// ---------- Commentary ----------
@Schema({ collection: "commentary", timestamps: true })
export class Commentary {
  @Prop({ required: true }) matchId!: string;
  @Prop({ required: true }) seq!: number;
  @Prop({ required: true }) cycle!: number;
  @Prop({ required: true }) text!: string;
  @Prop({ required: true, enum: ["ai", "fallback"], default: "ai" })
  source!: string;
}

export type CommentaryDocument = HydratedDocument<Commentary>;

// ---------- InningsSummary ----------
@Schema({ collection: "innings summaries", timestamps: true })
export class InningsSummary {
  @Prop({ required: true }) matchId!: string;
  @Prop({ required: true }) cycle!: number;
  @Prop({ required: true }) innings!: number;
  @Prop({ type: [Object], required: true }) highlights!: {
    title: string;
    detail: string;
  }[];
  @Prop({ required: true, enum: ["ai", "fallback"], default: "fallback" })
  source!: string;
}

export type InningsSummaryDocument = HydratedDocument<InningsSummary>;

// ---------- OutboxEvent ----------
@Schema({ collection: "outboxevents", timestamps: true })
export class OutboxEvent {
  @Prop({ required: true, unique: true }) eventId!: string;
  @Prop({ required: true }) matchId!: string;
  @Prop({ required: true }) type!: string;
  @Prop({ required: true }) seq!: number;
  @Prop({ type: Object, required: true }) payload!: Record<string, unknown>;
  @Prop({ required: true, default: "pending" }) status!: string;
  @Prop({ type: Date, default: null }) publishedAt!: Date | null;
  @Prop({ default: 0 }) attempts!: number;
}

export type OutboxEventDocument = HydratedDocument<OutboxEvent>;

// ---------- SimulatorLease ----------
@Schema({ collection: "simulatorleases", timestamps: true })
export class SimulatorLease {
  @Prop({ required: true, unique: true }) matchId!: string;
  @Prop({ required: true }) owner!: string;
  @Prop({ required: true }) expiresAt!: Date;
  @Prop({ required: true, default: 0 }) fence!: number;
}

export type SimulatorLeaseDocument = HydratedDocument<SimulatorLease>;

// ---------- IdempotencyRecord ----------
@Schema({ collection: "idempotency", timestamps: true })
export class IdempotencyRecord {
  @Prop({ required: true }) key!: string;
  @Prop({ required: true }) operation!: string;
  @Prop({ required: true }) userId!: string;
  @Prop({ required: true }) payloadHash!: string;
  @Prop({ type: Object, required: true }) result!: Record<string, unknown>;
  @Prop({ required: true, default: () => new Date() }) expiresAt!: Date;
}

export type IdempotencyRecordDocument = HydratedDocument<IdempotencyRecord>;

export const UserSchema = SchemaFactory.createForClass(User);
export const MatchSchema = SchemaFactory.createForClass(Match);
export const DeliverySchema = SchemaFactory.createForClass(Delivery);
export const OverStateSchema = SchemaFactory.createForClass(OverState);
export const PredictionSchema = SchemaFactory.createForClass(Prediction);
export const LeaderboardEntrySchema =
  SchemaFactory.createForClass(LeaderboardEntry);
export const ChatMessageSchema = SchemaFactory.createForClass(ChatMessage);
export const CommentarySchema = SchemaFactory.createForClass(Commentary);
export const InningsSummarySchema =
  SchemaFactory.createForClass(InningsSummary);
export const OutboxEventSchema = SchemaFactory.createForClass(OutboxEvent);
export const SimulatorLeaseSchema =
  SchemaFactory.createForClass(SimulatorLease);
export const IdempotencyRecordSchema =
  SchemaFactory.createForClass(IdempotencyRecord);

export function registerIndexes(): void {
  SimulatorLeaseSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  DeliverySchema.index({ matchId: 1, seq: 1 }, { unique: true });
  PredictionSchema.index(
    { matchId: 1, cycle: 1, innings: 1, over: 1, userId: 1 },
    { unique: true },
  );
  OverStateSchema.index(
    { matchId: 1, cycle: 1, innings: 1, over: 1 },
    { unique: true },
  );
  LeaderboardEntrySchema.index({ matchId: 1, userId: 1 }, { unique: true });
  CommentarySchema.index({ matchId: 1, seq: 1 }, { unique: true });
  ChatMessageSchema.index({ matchId: 1, createdAt: -1, _id: -1 });
  InningsSummarySchema.index(
    { matchId: 1, cycle: 1, innings: 1 },
    { unique: true },
  );
  OutboxEventSchema.index({ status: 1, createdAt: 1 });
  OutboxEventSchema.index({ type: 1, matchId: 1 });
  IdempotencyRecordSchema.index(
    { userId: 1, operation: 1, key: 1 },
    { unique: true },
  );
  IdempotencyRecordSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
}

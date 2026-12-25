import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import {
  ChatMessage,
  ChatMessageDocument,
  OutboxEvent,
  OutboxEventDocument,
  User,
  UserDocument,
} from "../database/schemas";
import { ModerationService } from "../ai/moderation.service";
import { RateLimitService } from "../common/utils/rate-limit.service";
import { IdempotencyService } from "../common/utils/idempotency.service";
import {
  badRequest,
  unauthorized,
  unprocessable,
  unavailable,
} from "../common/errors/api.errors";
import { moderationRejections } from "../observability/metrics";
import { JwtPayload } from "../auth/jwt-payload.interface";
import { OutboxService } from "../outbox/outbox.service";

@Injectable()
export class ChatService {
  constructor(
    @InjectModel(ChatMessage.name)
    private readonly chats: Model<ChatMessageDocument>,
    private readonly moderation: ModerationService,
    private readonly rateLimit: RateLimitService,
    @InjectModel(OutboxEvent.name)
    private readonly outbox: Model<OutboxEventDocument>,
    @InjectModel(User.name)
    private readonly users: Model<UserDocument>,
    private readonly idempotency: IdempotencyService,
    private readonly outboxPublisher: OutboxService,
  ) {}

  /** Normalizes unicode and collapses whitespace. */
  private normalizeText(text: string): string {
    return text.normalize("NFKC").replace(/\s+/g, " ").trim();
  }

  async post(
    matchId: string,
    user: JwtPayload,
    rawText: string,
    idempotencyKey?: string,
  ): Promise<unknown> {
    const text = this.normalizeText(rawText);
    if (text.length === 0) throw badRequest("Message cannot be blank");

    const request = { matchId, text };
    const cached = await this.idempotency.lookup<Record<string, unknown>>(
      user.sub,
      "chat",
      idempotencyKey,
      request,
    );
    if (cached) return cached;

    // Distributed rate limit (Redis atomic INCR+EXPIRE).
    await this.rateLimit.consumeChat(user.sub, matchId);

    // AI moderation before persistence / publication. Fails closed.
    const verdict = await this.moderation.moderate(text);
    if (verdict === null) {
      throw unavailable("Moderation unavailable; try again shortly");
    }
    if (!verdict.allowed) {
      moderationRejections.inc();
      throw unprocessable("Message rejected by moderation");
    }

    const author = await this.users
      .findById(user.sub)
      .select({ name: 1 })
      .lean()
      .exec();
    if (!author) throw unauthorized("Chat author is no longer available");

    const result = await this.idempotency.execute(
      user.sub,
      "chat",
      idempotencyKey,
      request,
      async (session) => {
        const [createdDocument] = await this.chats.create(
          [
            {
              matchId,
              userId: user.sub,
              userName: author.name,
              text,
              moderation: "accepted",
              idempotencyKey: idempotencyKey ?? null,
            },
          ],
          { session },
        );
        const createdAt = createdDocument.get("createdAt") as Date;
        const result = {
          id: String(createdDocument._id),
          text,
          createdAt,
        };
        await this.outbox.create(
          [
            {
              eventId: idempotencyKey
                ? `chat:${user.sub}:${idempotencyKey}`
                : `chat:${String(createdDocument._id)}`,
              matchId,
              type: "chat",
              seq: 0,
              payload: {
                type: "chat",
                matchId,
                seq: 0,
                payload: {
                  ...result,
                  userId: user.sub,
                  userName: author.name,
                },
              },
            },
          ],
          { session },
        );
        return result;
      },
    );
    await this.outboxPublisher.publishPending();
    return result;
  }

  async history(
    matchId: string,
    before?: string,
    limit = 50,
  ): Promise<unknown> {
    const pageSize = Math.min(Math.max(limit, 1), 200);
    const query: Record<string, unknown> = { matchId };
    if (before) {
      if (!/^[a-fA-F0-9]{24}$/.test(before)) {
        throw badRequest("Invalid chat cursor");
      }
      const cursor = await this.chats
        .findOne({ _id: new Types.ObjectId(before), matchId })
        .select({ createdAt: 1 })
        .lean()
        .exec();
      if (!cursor) throw badRequest("Chat cursor was not found for this match");
      query.$or = [
        { createdAt: { $lt: cursor.createdAt } },
        { createdAt: cursor.createdAt, _id: { $lt: cursor._id } },
      ];
    }
    const rows = await this.chats
      .find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(pageSize + 1)
      .lean()
      .exec();
    const hasMore = rows.length > pageSize;
    const messages = hasMore ? rows.slice(0, pageSize) : rows;
    return {
      messages,
      nextCursor: hasMore ? String(messages[messages.length - 1]._id) : null,
    };
  }
}

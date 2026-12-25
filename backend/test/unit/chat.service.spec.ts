import { ClientSession, Model } from "mongoose";
import { ChatService } from "../../src/chat/chat.service";
import {
  ChatMessageDocument,
  OutboxEventDocument,
  UserDocument,
} from "../../src/database/schemas";
import { ModerationService } from "../../src/ai/moderation.service";
import { RateLimitService } from "../../src/common/utils/rate-limit.service";
import { IdempotencyService } from "../../src/common/utils/idempotency.service";
import { OutboxService } from "../../src/outbox/outbox.service";

describe("ChatService", () => {
  it("uses the account display name in stored chat and its outbox event", async () => {
    const userQuery = {
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue({ name: "Display Name" }),
    };
    const users = {
      findById: jest.fn().mockReturnValue(userQuery),
    };
    const createdAt = new Date("2026-01-01T00:00:00.000Z");
    const chats = {
      create: jest
        .fn()
        .mockResolvedValue([{ _id: "message-id", get: () => createdAt }]),
    };
    const outbox = { create: jest.fn().mockResolvedValue(undefined) };
    const moderation = {
      moderate: jest.fn().mockResolvedValue({ allowed: true, reason: "clear" }),
    };
    const rateLimit = { consumeChat: jest.fn().mockResolvedValue(undefined) };
    const idempotency = {
      lookup: jest.fn().mockResolvedValue(null),
      execute: jest.fn(
        async (
          _userId: string,
          _operation: string,
          _key: string | undefined,
          _payload: unknown,
          action: (session: ClientSession) => Promise<unknown>,
        ) => action({} as ClientSession),
      ),
    };
    const outboxPublisher = {
      publishPending: jest.fn().mockResolvedValue(undefined),
    };

    const service = new ChatService(
      chats as unknown as Model<ChatMessageDocument>,
      moderation as unknown as ModerationService,
      rateLimit as unknown as RateLimitService,
      outbox as unknown as Model<OutboxEventDocument>,
      users as unknown as Model<UserDocument>,
      idempotency as unknown as IdempotencyService,
      outboxPublisher as unknown as OutboxService,
    );

    await service.post(
      "demo",
      { sub: "user-id", email: "private@example.test", role: "fan" },
      "Great match!",
    );

    const stored = chats.create.mock.calls[0][0] as Array<
      Record<string, unknown>
    >;
    const event = outbox.create.mock.calls[0][0] as Array<{
      payload: { payload: { userName: string } };
    }>;
    expect(stored[0].userName).toBe("Display Name");
    expect(event[0].payload.payload.userName).toBe("Display Name");
    expect(outboxPublisher.publishPending).toHaveBeenCalledTimes(1);
  });
});

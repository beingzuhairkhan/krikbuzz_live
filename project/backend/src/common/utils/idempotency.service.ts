import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'crypto';
import { ClientSession, Model } from 'mongoose';
import {
  IdempotencyRecord,
  IdempotencyRecordDocument,
} from '../../database/schemas';
import { badRequest, conflict } from '../errors/api.errors';

type IdempotentResult = Record<string, unknown>;

@Injectable()
export class IdempotencyService {
  constructor(
    @InjectModel(IdempotencyRecord.name)
    private readonly records: Model<IdempotencyRecordDocument>,
  ) {}

  async lookup<T extends IdempotentResult>(
    userId: string,
    operation: string,
    key: string | undefined,
    payload: unknown,
  ): Promise<T | null> {
    if (!key) return null;
    this.validateKey(key);
    const record = await this.records
      .findOne({ userId, operation, key })
      .lean()
      .exec();
    return record ? this.resolve<T>(record, this.hash(payload)) : null;
  }

  async execute<T extends IdempotentResult>(
    userId: string,
    operation: string,
    key: string | undefined,
    payload: unknown,
    action: (session: ClientSession) => Promise<T>,
  ): Promise<T> {
    if (key) this.validateKey(key);
    const payloadHash = this.hash(payload);
    const identity = key ? { userId, operation, key } : null;

    if (key) {
      const cached = await this.lookup<T>(userId, operation, key, payload);
      if (cached) return cached;
    }

    const session = await this.records.startSession();
    try {
      return await session.withTransaction(async () => {
        if (identity) {
          const existing = await this.records
            .findOne(identity)
            .session(session)
            .lean()
            .exec();
          if (existing) return this.resolve<T>(existing, payloadHash);
        }

        const result = await action(session);
        if (identity) {
          await this.records.create(
            [
              {
                ...identity,
                payloadHash,
                result,
                expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
              },
            ],
            { session },
          );
        }
        return result;
      });
    } catch (error) {
      if (identity && this.isDuplicateKey(error)) {
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const existing = await this.records
            .findOne(identity)
            .lean()
            .exec();
          if (existing) return this.resolve<T>(existing, payloadHash);
          await new Promise((resolve) => setTimeout(resolve, 20 * (attempt + 1)));
        }
      }
      throw error;
    } finally {
      await session.endSession();
    }
  }

  private resolve<T extends IdempotentResult>(
    record: Pick<IdempotencyRecord, 'payloadHash' | 'result'>,
    payloadHash: string,
  ): T {
    if (record.payloadHash !== payloadHash) {
      throw conflict('Idempotency-Key was already used with a different payload');
    }
    return record.result as T;
  }

  private hash(payload: unknown): string {
    const canonical = JSON.stringify(this.canonicalize(payload)) ?? 'null';
    return createHash('sha256')
      .update(canonical)
      .digest('hex');
  }

  private canonicalize(value: unknown): unknown {
    if (Array.isArray(value)) return value.map((item) => this.canonicalize(item));
    if (typeof value !== 'object' || value === null) return value;
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => [key, this.canonicalize(item)]);
    return Object.fromEntries(entries);
  }

  private validateKey(key: string): void {
    if (key.trim().length === 0 || key.length > 128) {
      throw badRequest('Idempotency-Key must contain 1 to 128 characters');
    }
  }

  private isDuplicateKey(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      (error as { code?: number }).code === 11000
    );
  }
}

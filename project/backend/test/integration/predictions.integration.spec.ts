import { getModelToken } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { INestApplication } from '@nestjs/common';
import {
  Match,
  MatchDocument,
  Delivery,
  DeliveryDocument,
  InningsSummary,
  InningsSummaryDocument,
  OutboxEvent,
  OutboxEventDocument,
  User,
  UserDocument,
} from '../../src/database/schemas';
import { PredictionsService } from '../../src/predictions/predictions.service';
import { SimulatorService } from '../../src/simulator/simulator.service';
import { InningsSummaryService } from '../../src/ai/innings-summary.service';
import {
  closeRealTestApp,
  createRealTestApp,
} from '../helpers/real-test-app';

describe('MongoDB transaction integration', () => {
  let app: INestApplication | undefined;

  beforeAll(async () => {
    app = await createRealTestApp();
  });

  afterAll(async () => {
    if (app) await closeRealTestApp(app);
  });

  it('is idempotent, rejects late predictions, and settles points exactly once', async () => {
    const application = app;
    if (!application) throw new Error('Test application was not initialized');
    const matchId = `prediction-${Date.now()}`;
    const users = application.get<Model<UserDocument>>(getModelToken(User.name));
    const matches = application.get<Model<MatchDocument>>(getModelToken(Match.name));
    const [fan] = await users.create([
      {
        email: `${matchId}@example.test`,
        name: 'Prediction Fan',
        passwordHash: 'test-only',
        role: 'fan',
        points: 0,
      },
    ]);
    await matches.create({
      publicId: matchId,
      teamA: { name: 'Home', short: 'HOM' },
      teamB: { name: 'Away', short: 'AWY' },
      rosterA: [
        { id: 'home-1', name: 'Home batter', role: 'batter' },
        { id: 'home-2', name: 'Home partner', role: 'batter' },
      ],
      rosterB: [{ id: 'away-1', name: 'Away bowler', role: 'bowler' }],
      status: 'live',
      cycle: 1,
      innings: 1,
      over: 0,
      lastSeq: 0,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      extras: { wide: 0, noball: 0, bye: 0, legbye: 0 },
      currentBatters: null,
      currentBowler: null,
      scoreSnapshot: null,
      version: 0,
    });

    const predictions = application.get(PredictionsService);
    const user = {
      sub: String(fan._id),
      email: fan.email,
      role: 'fan' as const,
    };
    const body = { innings: 1, over: 1, bucket: '6-10' };
    const created = await predictions.submit(
      matchId,
      user,
      body,
      'prediction-idempotency-1',
    );
    expect(
      await predictions.submit(
        matchId,
        user,
        body,
        'prediction-idempotency-1',
      ),
    ).toEqual(created);
    await expect(
      predictions.submit(
        matchId,
        user,
        { ...body, bucket: '0-5' },
        'prediction-idempotency-1',
      ),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      predictions.submit(matchId, user, body, 'prediction-duplicate-key'),
    ).rejects.toMatchObject({ status: 409 });

    await application.get(SimulatorService).simulateOneDelivery(matchId, true);
    const [lateFan] = await users.create([
      {
        email: `${matchId}-late@example.test`,
        name: 'Late Fan',
        passwordHash: 'test-only',
        role: 'fan',
        points: 0,
      },
    ]);
    await expect(
      predictions.submit(
        matchId,
        { sub: String(lateFan._id), email: lateFan.email, role: 'fan' },
        body,
        'prediction-after-first-ball',
      ),
    ).rejects.toMatchObject({ status: 409 });

    await Promise.all([
      predictions.settleOver(matchId, 1, 1, 1, 6),
      predictions.settleOver(matchId, 1, 1, 1, 6),
    ]);
    expect(await predictions.getLeaderboard(matchId)).toEqual([
      expect.objectContaining({ points: 10, correctBuckets: 1 }),
    ]);

    const summaries = application.get(InningsSummaryService);
    await summaries.generate(matchId, 1, 1);
    await summaries.generate(matchId, 1, 1);
    const summaryRecords = application.get<Model<InningsSummaryDocument>>(
      getModelToken(InningsSummary.name),
    );
    const outbox = application.get<Model<OutboxEventDocument>>(
      getModelToken(OutboxEvent.name),
    );
    const summary = await summaryRecords
      .findOne({ matchId, cycle: 1, innings: 1 })
      .lean()
      .exec();
    expect(summary?.highlights).toHaveLength(3);
    expect(summary?.source).toBe('fallback');
    expect(
      await outbox.countDocuments({
        eventId: `innings-summary:${matchId}:1:1`,
      }),
    ).toBe(1);

    await expect(
      predictions.submit(
        matchId,
        user,
        body,
        'prediction-idempotency-late',
      ),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('rolls completed cycles forward without deleting delivery history or resetting seq', async () => {
    const application = app;
    if (!application) throw new Error('Test application was not initialized');
    const matchId = `cycle-${Date.now()}`;
    const matches = application.get<Model<MatchDocument>>(getModelToken(Match.name));
    const match = await matches.create({
      publicId: matchId,
      teamA: { name: 'Home', short: 'HOM' },
      teamB: { name: 'Away', short: 'AWY' },
      rosterA: [],
      rosterB: [],
      status: 'completed',
      cycle: 2,
      innings: 2,
      over: 20,
      lastSeq: 41,
      runs: 120,
      wickets: 10,
      legalBalls: 120,
      extras: { wide: 0, noball: 0, bye: 0, legbye: 0 },
      currentBatters: null,
      currentBowler: null,
      scoreSnapshot: null,
      version: 5,
    });
    const deliveries = application.get<Model<DeliveryDocument>>(
      getModelToken(Delivery.name),
    );
    await deliveries.create({
      matchId,
      seq: 41,
      cycle: 2,
      innings: 2,
      over: 20,
      ballInOver: 6,
      batterId: 'home-1',
      bowlerId: 'away-1',
      runsOffBat: 0,
      extras: { wide: 0, noball: 0, bye: 0, legbye: 0 },
      totalRuns: 0,
      legal: true,
      wicket: null,
    });

    await application.get(SimulatorService).startNewCycle(match);

    const current = await matches.findOne({ publicId: matchId }).lean().exec();
    expect(current).toMatchObject({
      cycle: 3,
      status: 'live',
      innings: 1,
      lastSeq: 41,
    });
    expect(await deliveries.countDocuments({ matchId })).toBe(1);
  });
});

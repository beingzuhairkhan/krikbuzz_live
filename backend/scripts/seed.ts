import 'reflect-metadata';
import mongoose from 'mongoose';
import { getModelToken } from '@nestjs/mongoose';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { Match, MatchDocument } from '../src/database/schemas';

async function seed(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });
  const model = app.get<mongoose.Model<MatchDocument>>(
    getModelToken(Match.name),
  );

  const existing = await model.findOne({ publicId: 'demo' }).exec();
  if (existing) {
    // eslint-disable-next-line no-console
    console.log('Demo match already seeded; preserving existing state.');
    await app.close();
    return;
  }

  const rosterA = Array.from({ length: 11 }, (_, i) => ({
    id: `a${i + 1}`,
    name: ['Ravi Menon', 'Karan Shah', 'Devika Pillai', 'Arjun Bose', 'Rohit Verma', 'Sana Iyer', 'Nikhil Rao', 'Tara Kapoor', 'Vikram Nair', 'Maya Sen', 'Aditya Ghosh'][i],
    role: 'batter',
  }));
  const rosterB = Array.from({ length: 11 }, (_, i) => ({
    id: `b${i + 1}`,
    name: ['Zoya Khan', 'Farhan Ali', 'Meera Joshi', 'Kabir Malhotra', 'Ishita Roy', 'Sameer Qureshi', 'Lakshmi Nair', 'Rahul Bakshi', 'Anjali Desai', 'Yusuf Khan', 'Neha Bhatt'][i],
    role: 'batter',
  }));

  await model.create({
    publicId: 'demo',
    teamA: { name: 'Coastal Chargers', short: 'CCH' },
    teamB: { name: 'Highland Hawks', short: 'HHK' },
    rosterA,
    rosterB,
    status: 'live',
    cycle: 1,
    innings: 1,
    over: 0,
    lastSeq: 0,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: { wide: 0, noball: 0, bye: 0, legbye: 0 },
    currentBatters: { striker: 'a1', nonStriker: 'a2' },
    currentBowler: 'b1',
    scoreSnapshot: null,
    version: 0,
  });
  // eslint-disable-next-line no-console
  console.log('Demo match seeded.');
  await app.close();
}

void seed();

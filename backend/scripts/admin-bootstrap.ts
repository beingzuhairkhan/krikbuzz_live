import 'reflect-metadata';
import * as readline from 'readline';
import mongoose from 'mongoose';
import * as bcrypt from 'bcrypt';
import { getModelToken } from '@nestjs/mongoose';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { User, UserDocument } from '../src/database/schemas';

function ask(q: string): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) =>
    rl.question(q, (a) => {
      rl.close();
      resolve(a.trim());
    }),
  );
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });
  const email = process.env.ADMIN_BOOTSTRAP_EMAIL || (await ask('Admin email: '));
  const password =
    process.env.ADMIN_BOOTSTRAP_PASSWORD || (await ask('Admin password (min 12 chars): '));
  const name = process.env.ADMIN_BOOTSTRAP_NAME || (await ask('Admin name: '));

  if (!email || !password || password.length < 12) {
    // eslint-disable-next-line no-console
    console.error('Email and a password of at least 12 characters are required.');
    process.exit(1);
  }

  const userModel = app.get<mongoose.Model<UserDocument>>(
    getModelToken(User.name),
  );
  const hash = await bcrypt.hash(password, 12);
  try {
    await userModel.create({
      email: email.trim().toLowerCase(),
      passwordHash: hash,
      name: name || 'Admin',
      role: 'admin',
      points: 0,
    });
    // eslint-disable-next-line no-console
    console.log('Admin created.');
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error(
      'Failed to create admin:',
      err instanceof Error ? err.name : 'unknown error',
    );
    process.exitCode = 1;
  }
  await app.close();
}

void bootstrap();

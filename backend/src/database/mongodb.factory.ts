import { MongooseModuleOptions } from '@nestjs/mongoose';

export const mongooseConfigFactory = (
  env: Record<string, unknown>,
): MongooseModuleOptions => ({
  uri: env.MONGODB_URI as string,
  dbName: env.MONGODB_DB as string,
  maxPoolSize: env.MONGO_MAX_POOL as number,
  serverSelectionTimeoutMS: env.MONGO_SERVER_SELECTION_MS as number,
  retryWrites: true,
  writeConcern: { w: 'majority' },
});

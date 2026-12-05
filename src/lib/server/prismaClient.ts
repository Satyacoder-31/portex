import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

declare global {
  // eslint-disable-next-line no-var
  var __portex_prisma: PrismaClient | undefined;
  // eslint-disable-next-line no-var
  var __portex_pg_pool: Pool | undefined;
}

export function isPostgresConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

export function getPrismaClient(): PrismaClient | null {
  if (!isPostgresConfigured()) return null;

  if (globalThis.__portex_prisma) {
    return globalThis.__portex_prisma;
  }

  const connectionString = process.env.DATABASE_URL!.trim();
  const pool =
    globalThis.__portex_pg_pool ||
    new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 5000,
    });

  globalThis.__portex_pg_pool = pool;
  const adapter = new PrismaPg(pool);
  const client = new PrismaClient({ adapter });
  globalThis.__portex_prisma = client;
  return client;
}

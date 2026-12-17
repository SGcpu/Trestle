import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePglite, type PgliteDatabase } from 'drizzle-orm/pglite';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

export type AppDatabase = PgliteDatabase<typeof schema> | NodePgDatabase<typeof schema>;

export interface DbConnection {
  db: AppDatabase;
  execRawSql: (sql: string) => Promise<void>;
  close: () => Promise<void>;
  driver: 'pglite' | 'postgres';
}

export async function createDbConnection(databaseUrl?: string): Promise<DbConnection> {
  const url = databaseUrl || process.env.DATABASE_URL || 'pglite://./data/opensetu-pg';

  if (url.startsWith('postgres://') || url.startsWith('postgresql://')) {
    const pool = new pg.Pool({ connectionString: url });
    const db = drizzlePg(pool, { schema });
    return {
      db,
      driver: 'postgres',
      execRawSql: async (sql: string) => {
        await pool.query(sql);
      },
      close: async () => {
        await pool.end();
      },
    };
  }

  let client: PGlite;
  if (url === 'memory://' || url === ':memory:') {
    client = new PGlite();
  } else {
    const rawPath = url.startsWith('pglite://') ? url.slice('pglite://'.length) : url;
    const resolvedPath = path.resolve(rawPath);
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    client = new PGlite(resolvedPath);
  }

  await client.waitReady;
  const db = drizzlePglite(client, { schema });

  return {
    db,
    driver: 'pglite',
    execRawSql: async (sql: string) => {
      await client.exec(sql);
    },
    close: async () => {
      await client.close();
    },
  };
}

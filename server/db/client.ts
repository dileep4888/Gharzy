import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import mysql from 'mysql2/promise';
import type { Pool, PoolConnection, RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { config } from '../config.ts';

export type DbDialect = 'mysql' | 'sqlite';

export interface QueryResult {
  insertId: number;
  affectedRows: number;
}

export interface DbExecutor {
  dialect: DbDialect;
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  execute(sql: string, params?: unknown[]): Promise<QueryResult>;
}

const hasMysqlUrl =
  config.databaseUrl.startsWith('mysql://') || config.databaseUrl.startsWith('mysql2://');

export let dbDialect: DbDialect = hasMysqlUrl ? 'mysql' : 'sqlite';

let mysqlPool: Pool | null = null;
let mysqlDbOverride: string | null = null;
let sqliteDb: DatabaseSync | null = null;

function createMysqlPool(dbOverride?: string): Pool {
  const parsed = new URL(config.databaseUrl);
  const isLocalHost =
    parsed.hostname === 'localhost' ||
    parsed.hostname === '127.0.0.1' ||
    parsed.hostname === '::1';
  const sslParam = parsed.searchParams.get('ssl') || parsed.searchParams.get('ssl-mode');
  const useSsl =
    !isLocalHost || (sslParam !== null && sslParam !== 'false' && sslParam !== 'DISABLED');

  const rawDbName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  const databaseName = dbOverride || rawDbName || 'test';

  return mysql.createPool({
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 3306,
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: databaseName,
    connectTimeout: 4000,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    ...(useSsl
      ? {
          ssl: {
            minVersion: 'TLSv1.2',
            rejectUnauthorized: process.env.MYSQL_SSL_REJECT_UNAUTHORIZED !== 'false',
          },
        }
      : {}),
  });
}

function getMysqlPool(): Pool {
  if (!mysqlPool) {
    mysqlPool = createMysqlPool(mysqlDbOverride || undefined);
  }
  return mysqlPool;
}

export async function switchMysqlDatabase(nextDbName: string): Promise<void> {
  if (mysqlPool) {
    await mysqlPool.end().catch(() => {});
    mysqlPool = null;
  }
  mysqlDbOverride = nextDbName;
  mysqlPool = createMysqlPool(nextDbName);
}

export function fallbackToSqlite(reason: string): void {
  if (dbDialect === 'sqlite') return;
  console.warn(`[Gharzy DB] Falling back to local SQLite (${reason}).`);
  dbDialect = 'sqlite';
  if (mysqlPool) {
    void mysqlPool.end().catch(() => {});
    mysqlPool = null;
  }
}

function getSqliteDb(): DatabaseSync {
  if (!sqliteDb) {
    const dataDir = path.resolve(process.cwd(), 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const dbPath = path.join(dataDir, 'gharzy.db');
    sqliteDb = new DatabaseSync(dbPath);
    sqliteDb.exec('PRAGMA foreign_keys = ON;');
    sqliteDb.exec('PRAGMA journal_mode = WAL;');
  }
  return sqliteDb;
}

function createMysqlExecutor(conn: Pool | PoolConnection): DbExecutor {
  return {
    dialect: 'mysql',
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      const [rows] = await conn.execute<RowDataPacket[]>(
        sql,
        params as (string | number | boolean | null)[]
      );
      return rows as T[];
    },
    async queryOne<T = Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<T | null> {
      const [rows] = await conn.execute<RowDataPacket[]>(
        sql,
        params as (string | number | boolean | null)[]
      );
      return (rows[0] as T | undefined) ?? null;
    },
    async execute(sql: string, params: unknown[] = []): Promise<QueryResult> {
      const [result] = await conn.execute<ResultSetHeader>(
        sql,
        params as (string | number | boolean | null)[]
      );
      return {
        insertId: Number(result.insertId || 0),
        affectedRows: Number(result.affectedRows || 0),
      };
    },
  };
}

function normalizeSqliteParams(params: unknown[]): (string | number | bigint | Uint8Array | null)[] {
  return params.map((p) => {
    if (p === undefined) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    return p as string | number | bigint | Uint8Array | null;
  });
}

function createSqliteExecutor(instance: DatabaseSync): DbExecutor {
  return {
    dialect: 'sqlite',
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      const stmt = instance.prepare(sql);
      return stmt.all(...normalizeSqliteParams(params)) as T[];
    },
    async queryOne<T = Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<T | null> {
      const stmt = instance.prepare(sql);
      const row = stmt.get(...normalizeSqliteParams(params)) as T | undefined;
      return row ?? null;
    },
    async execute(sql: string, params: unknown[] = []): Promise<QueryResult> {
      const stmt = instance.prepare(sql);
      const info = stmt.run(...normalizeSqliteParams(params));
      return {
        insertId: Number(info.lastInsertRowid || 0),
        affectedRows: Number(info.changes || 0),
      };
    },
  };
}

function getActiveExecutor(): DbExecutor {
  return dbDialect === 'mysql'
    ? createMysqlExecutor(getMysqlPool())
    : createSqliteExecutor(getSqliteDb());
}

export const db: DbExecutor = {
  get dialect() {
    return dbDialect;
  },
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]> {
    return getActiveExecutor().query<T>(sql, params);
  },
  queryOne<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null> {
    return getActiveExecutor().queryOne<T>(sql, params);
  },
  execute(sql: string, params?: unknown[]): Promise<QueryResult> {
    return getActiveExecutor().execute(sql, params);
  },
};

export async function withTransaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
  if (dbDialect === 'mysql') {
    const conn = await getMysqlPool().getConnection();
    await conn.beginTransaction();
    try {
      const result = await fn(createMysqlExecutor(conn));
      await conn.commit();
      return result;
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  } else {
    const instance = getSqliteDb();
    instance.exec('BEGIN IMMEDIATE;');
    try {
      const result = await fn(createSqliteExecutor(instance));
      instance.exec('COMMIT;');
      return result;
    } catch (error) {
      instance.exec('ROLLBACK;');
      throw error;
    }
  }
}

export function getRawSqliteInstance(): DatabaseSync | null {
  return dbDialect === 'mysql' ? null : getSqliteDb();
}

import type { D1Database } from '@cloudflare/workers-types';
import type { CloudflareBindings } from '../types';

export function getDB(env: CloudflareBindings): D1Database {
  return env.DB;
}

// 通用查询助手
export async function queryOne<T>(
  db: D1Database,
  sql: string,
  params: unknown[] = []
): Promise<T | null> {
  const result = await db.prepare(sql).bind(...params).first<T>();
  return result ?? null;
}

export async function queryAll<T>(
  db: D1Database,
  sql: string,
  params: unknown[] = []
): Promise<T[]> {
  const result = await db.prepare(sql).bind(...params).all<T>();
  return result.results ?? [];
}

export async function execute(
  db: D1Database,
  sql: string,
  params: unknown[] = []
): Promise<D1Result> {
  return await db.prepare(sql).bind(...params).run();
}

export async function executeBatch(
  db: D1Database,
  statements: Array<{ sql: string; params: unknown[] }>
): Promise<D1Result[]> {
  return await db.batch(statements.map(s => db.prepare(s.sql).bind(...s.params)));
}

// 分页助手
export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export async function paginate<T>(
  db: D1Database,
  baseSql: string,
  countSql: string,
  params: unknown[],
  page = 1,
  pageSize = 20
): Promise<PaginatedResult<T>> {
  const offset = (page - 1) * pageSize;

  const [items, countResult] = await Promise.all([
    queryAll<T>(db, `${baseSql} LIMIT ? OFFSET ?`, [...params, pageSize, offset]),
    queryOne<{ total: number }>(db, countSql, params),
  ]);

  const total = countResult?.total ?? 0;
  const totalPages = Math.ceil(total / pageSize);

  return {
    items,
    total,
    page,
    pageSize,
    totalPages,
  };
}

// 事务助手（D1 不支持显式事务，但 batch 可以保证原子性）
export async function transaction<T>(
  db: D1Database,
  fn: (tx: { execute: typeof execute; queryOne: typeof queryOne; queryAll: typeof queryAll }) => Promise<T>
): Promise<T> {
  // D1 的 batch 是原子的，但这里提供一个简单的封装
  // 实际使用时建议直接用 db.batch
  return await fn({ execute, queryOne, queryAll });
}
import type { MemoryAdapter, MemoryMessage, MemorySession } from "@onyxtm/grammy-ai";
import { Pool } from "pg";

export interface PgPoolLike {
  query<T = unknown>(text: string, values?: unknown[]): Promise<{ rows: T[] }>;
}

export interface PostgresMemoryAdapterConfig {
  pool?: PgPoolLike;
  connectionString?: string;
  tableName?: string;
  autoCreateTable?: boolean;
}

interface MessageRow {
  session_id: string;
  idx: number;
  role: MemoryMessage["role"];
  content: string;
  name: string | null;
  timestamp: number;
  metadata: Record<string, unknown> | null;
}

export class PostgresMemoryAdapter implements MemoryAdapter {
  private readonly pool: PgPoolLike;
  private readonly tableName: string;
  private readonly autoCreateTable: boolean;
  private initialized = false;

  constructor(config: PostgresMemoryAdapterConfig = {}) {
    this.pool =
      config.pool ??
      new Pool({
        connectionString:
          config.connectionString ??
          process.env.POSTGRES_URL ??
          "postgres://postgres:postgres@localhost:5432/grammy_ai"
      });
    this.tableName = config.tableName ?? "grammy_ai_memory";
    this.autoCreateTable = config.autoCreateTable ?? true;
  }

  async getSession(sessionId: string): Promise<MemorySession> {
    await this.ensureTable();
    const { rows } = await this.pool.query<MessageRow>(
      `SELECT session_id, idx, role, content, name, timestamp, metadata
       FROM ${this.tableName}
       WHERE session_id = $1
       ORDER BY idx ASC`,
      [sessionId]
    );

    return {
      sessionId,
      messages: rows.map((row) => ({
        role: row.role,
        content: row.content,
        name: row.name ?? undefined,
        timestamp: Number(row.timestamp),
        metadata: row.metadata ?? undefined
      }))
    };
  }

  async setSession(session: MemorySession): Promise<void> {
    await this.ensureTable();
    await this.pool.query(`DELETE FROM ${this.tableName} WHERE session_id = $1`, [session.sessionId]);

    for (let index = 0; index < session.messages.length; index += 1) {
      const message = session.messages[index];
      if (!message) {
        continue;
      }
      await this.insertMessage(session.sessionId, index, message);
    }
  }

  async appendMessage(sessionId: string, message: MemoryMessage): Promise<void> {
    await this.ensureTable();
    const { rows } = await this.pool.query<{ next_idx: number }>(
      `SELECT COALESCE(MAX(idx), -1) + 1 AS next_idx
       FROM ${this.tableName}
       WHERE session_id = $1`,
      [sessionId]
    );

    const next = rows[0]?.next_idx ?? 0;
    await this.insertMessage(sessionId, next, message);
  }

  async clearSession(sessionId: string): Promise<void> {
    await this.ensureTable();
    await this.pool.query(`DELETE FROM ${this.tableName} WHERE session_id = $1`, [sessionId]);
  }

  async healthCheck(): Promise<{ ok: boolean; details?: string }> {
    try {
      await this.pool.query("SELECT 1");
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        details: error instanceof Error ? error.message : "Postgres health check failed"
      };
    }
  }

  private async insertMessage(sessionId: string, index: number, message: MemoryMessage): Promise<void> {
    await this.pool.query(
      `INSERT INTO ${this.tableName} (session_id, idx, role, content, name, timestamp, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        sessionId,
        index,
        message.role,
        message.content,
        message.name ?? null,
        message.timestamp,
        message.metadata ?? null
      ]
    );
  }

  private async ensureTable(): Promise<void> {
    if (!this.autoCreateTable || this.initialized) {
      return;
    }

    await this.pool.query(
      `CREATE TABLE IF NOT EXISTS ${this.tableName} (
        session_id TEXT NOT NULL,
        idx INTEGER NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        name TEXT,
        timestamp BIGINT NOT NULL,
        metadata JSONB,
        PRIMARY KEY (session_id, idx)
      )`
    );

    this.initialized = true;
  }
}

export function createPostgresMemoryAdapter(
  config: PostgresMemoryAdapterConfig = {}
): MemoryAdapter {
  return new PostgresMemoryAdapter(config);
}

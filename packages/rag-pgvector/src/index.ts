import { Pool } from "pg";
import type {
  RagDocument,
  RetrievalQuery,
  RetrievalResult,
  Retriever
} from "@onyxtm/grammy-ai-rag";

export interface EmbeddingProvider {
  embed(text: string): Promise<number[]>;
}

export interface PgVectorRetrieverConfig {
  pool?: Pool;
  connectionString?: string;
  tableName?: string;
  embeddingProvider: EmbeddingProvider;
  autoCreateTable?: boolean;
}

interface PgRow {
  id: string;
  content: string;
  source: string | null;
  metadata: Record<string, unknown> | null;
  score: number;
}

export class PgVectorRetriever implements Retriever {
  private readonly pool: Pool;
  private readonly tableName: string;
  private readonly embeddingProvider: EmbeddingProvider;
  private readonly autoCreateTable: boolean;
  private initialized = false;

  constructor(config: PgVectorRetrieverConfig) {
    this.pool =
      config.pool ??
      new Pool({
        connectionString:
          config.connectionString ??
          process.env.POSTGRES_URL ??
          "postgres://postgres:postgres@localhost:5432/grammy_ai"
      });
    this.tableName = config.tableName ?? "grammy_ai_docs";
    this.embeddingProvider = config.embeddingProvider;
    this.autoCreateTable = config.autoCreateTable ?? true;
  }

  async upsert(documents: RagDocument[], namespace = "default"): Promise<void> {
    await this.ensureTable();

    for (const document of documents) {
      const embedding = await this.embeddingProvider.embed(document.content);

      await this.pool.query(
        `INSERT INTO ${this.tableName} (id, namespace, content, source, metadata, embedding)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id, namespace)
         DO UPDATE SET content = EXCLUDED.content, source = EXCLUDED.source, metadata = EXCLUDED.metadata, embedding = EXCLUDED.embedding`,
        [
          document.id,
          namespace,
          document.content,
          document.source ?? null,
          document.metadata ?? null,
          `[${embedding.join(",")}]`
        ]
      );
    }
  }

  async query(input: RetrievalQuery): Promise<RetrievalResult[]> {
    await this.ensureTable();
    const embedding = await this.embeddingProvider.embed(input.query);
    const topK = input.topK ?? 5;

    const { rows } = await this.pool.query<PgRow>(
      `SELECT id, content, source, metadata, 1 - (embedding <=> $1::vector) AS score
       FROM ${this.tableName}
       WHERE namespace = $2
       ORDER BY embedding <=> $1::vector
       LIMIT $3`,
      [`[${embedding.join(",")}]`, input.namespace ?? "default", topK]
    );

    return rows.map((row) => ({
      id: row.id,
      content: row.content,
      score: Number(row.score),
      source: row.source ?? undefined,
      metadata: row.metadata ?? undefined
    }));
  }

  async delete(ids: string[], namespace = "default"): Promise<void> {
    await this.ensureTable();
    await this.pool.query(`DELETE FROM ${this.tableName} WHERE id = ANY($1::text[]) AND namespace = $2`, [
      ids,
      namespace
    ]);
  }

  async healthCheck(): Promise<{ ok: boolean; details?: string }> {
    try {
      await this.pool.query("SELECT 1");
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        details: error instanceof Error ? error.message : "pgvector health check failed"
      };
    }
  }

  private async ensureTable(): Promise<void> {
    if (!this.autoCreateTable || this.initialized) {
      return;
    }

    await this.pool.query("CREATE EXTENSION IF NOT EXISTS vector");
    await this.pool.query(
      `CREATE TABLE IF NOT EXISTS ${this.tableName} (
        id TEXT NOT NULL,
        namespace TEXT NOT NULL,
        content TEXT NOT NULL,
        source TEXT,
        metadata JSONB,
        embedding VECTOR(1536) NOT NULL,
        PRIMARY KEY (id, namespace)
      )`
    );
    this.initialized = true;
  }
}

export function createPgVectorRetriever(config: PgVectorRetrieverConfig): Retriever {
  return new PgVectorRetriever(config);
}
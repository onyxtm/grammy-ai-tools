import { describe, expect, test } from "vitest";
import {
  PgVectorRetriever,
  createPgVectorRetriever,
  type EmbeddingProvider
} from "../src/index";

class FakePool {
  readonly queries: Array<{ text: string; values?: unknown[] }> = [];
  failHealth = false;

  async query<T = unknown>(text: string, values?: unknown[]): Promise<{ rows: T[] }> {
    this.queries.push({ text, values });

    if (this.failHealth && text === "SELECT 1") {
      throw new Error("db-down");
    }

    if (text.includes("SELECT id, content, source, metadata")) {
      return {
        rows: [
          {
            id: "doc-1",
            content: "hello",
            source: "docs",
            metadata: { a: 1 },
            score: 0.9
          } as T
        ]
      };
    }

    return { rows: [] as T[] };
  }
}

const embeddingProvider: EmbeddingProvider = {
  embed: async () => [0.1, 0.2, 0.3]
};

describe("pgvector adapter", () => {
  test("exports create function", () => {
    expect(typeof createPgVectorRetriever).toBe("function");
  });

  test("create helper returns retriever instance", () => {
    const retriever = createPgVectorRetriever({
      pool: new FakePool() as never,
      embeddingProvider
    });
    expect(retriever).toBeInstanceOf(PgVectorRetriever);
  });

  test("upserts/query/deletes documents", async () => {
    const pool = new FakePool();
    const retriever = new PgVectorRetriever({
      pool: pool as never,
      tableName: "docs_table",
      embeddingProvider
    });

    await retriever.upsert([
      {
        id: "doc-1",
        content: "content",
        source: "src",
        metadata: { lang: "en" }
      }
    ]);

    const queried = await retriever.query({
      query: "content",
      namespace: "my-ns",
      topK: 3
    });
    expect(queried).toEqual([
      {
        id: "doc-1",
        content: "hello",
        score: 0.9,
        source: "docs",
        metadata: { a: 1 }
      }
    ]);

    await retriever.delete(["doc-1"], "my-ns");

    expect(pool.queries.some((entry) => entry.text.includes("CREATE EXTENSION"))).toBe(true);
    expect(pool.queries.some((entry) => entry.text.includes("CREATE TABLE IF NOT EXISTS"))).toBe(true);
    expect(pool.queries.some((entry) => entry.text.includes("INSERT INTO docs_table"))).toBe(true);
    expect(pool.queries.some((entry) => entry.text.includes("DELETE FROM docs_table"))).toBe(true);
  });

  test("skips table creation when autoCreateTable is disabled", async () => {
    const pool = new FakePool();
    const retriever = new PgVectorRetriever({
      pool: pool as never,
      tableName: "docs_table",
      embeddingProvider,
      autoCreateTable: false
    });

    await retriever.upsert([
      {
        id: "doc-1",
        content: "content",
        metadata: {}
      }
    ]);

    expect(pool.queries.some((entry) => entry.text.includes("CREATE TABLE"))).toBe(false);
  });

  test("returns health failure details", async () => {
    const pool = new FakePool();
    pool.failHealth = true;

    const retriever = new PgVectorRetriever({
      pool: pool as never,
      embeddingProvider
    });

    await expect(retriever.healthCheck()).resolves.toEqual({
      ok: false,
      details: "db-down"
    });
  });

  test("supports default pool construction when no pool is provided", () => {
    const retriever = new PgVectorRetriever({
      embeddingProvider,
      autoCreateTable: false
    });

    expect(retriever).toBeInstanceOf(PgVectorRetriever);
  });
});

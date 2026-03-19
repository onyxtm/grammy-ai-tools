import { describe, expect, test } from "vitest";
import { QdrantRetriever, createQdrantRetriever } from "../src/index";

class FakeQdrantClient {
  readonly collections: Array<{ name: string }> = [];
  readonly upserts: unknown[] = [];
  readonly deletions: unknown[] = [];
  failHealth = false;

  async getCollections(): Promise<{ collections: Array<{ name: string }> }> {
    if (this.failHealth) {
      throw new Error("qdrant-down");
    }
    return { collections: this.collections };
  }

  async createCollection(
    name: string,
    _config: { vectors: { size: number; distance: "Cosine" | "Euclid" | "Dot" } }
  ): Promise<void> {
    this.collections.push({ name });
  }

  async upsert(
    _collection: string,
    payload: {
      wait: boolean;
      points: Array<{
        id: string;
        vector: number[];
      }>;
    }
  ): Promise<void> {
    this.upserts.push(payload);
  }

  async search(): Promise<Array<{ id: string; score: number; payload: Record<string, unknown> }>> {
    return [
      {
        id: "default:doc-1",
        score: 0.77,
        payload: {
          content: "retrieved-content",
          source: "docs",
          metadata: { k: "v" }
        }
      }
    ];
  }

  async delete(
    _collection: string,
    payload: {
      wait: boolean;
      points: string[];
    }
  ): Promise<void> {
    this.deletions.push(payload.points);
  }
}

describe("qdrant adapter", () => {
  test("exports create function", () => {
    expect(typeof createQdrantRetriever).toBe("function");
  });

  test("creates collection, upserts, queries and deletes", async () => {
    const client = new FakeQdrantClient();
    const retriever = new QdrantRetriever({
      client: client as never,
      collection: "docs",
      vectorSize: 3,
      embed: async () => [0.1, 0.2, 0.3]
    });

    await retriever.upsert([
      {
        id: "doc-1",
        content: "hello",
        source: "docs",
        metadata: { topic: "grammy" }
      }
    ]);

    const results = await retriever.query({ query: "hello", namespace: "default" });
    expect(results).toEqual([
      {
        id: "default:doc-1",
        content: "retrieved-content",
        source: "docs",
        metadata: { k: "v" },
        score: 0.77
      }
    ]);

    await retriever.delete(["doc-1"], "default");

    expect(client.collections).toEqual([{ name: "docs" }]);
    expect(client.upserts).toHaveLength(1);
    expect(client.deletions).toEqual([["default:doc-1"]]);
  });

  test("reports health failures", async () => {
    const client = new FakeQdrantClient();
    client.failHealth = true;

    const retriever = new QdrantRetriever({
      client: client as never,
      collection: "docs",
      vectorSize: 3,
      embed: async () => [0.1, 0.2, 0.3]
    });

    await expect(retriever.healthCheck()).resolves.toEqual({
      ok: false,
      details: "qdrant-down"
    });
  });
});

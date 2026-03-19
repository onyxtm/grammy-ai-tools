import { describe, expect, test } from "vitest";
import { QdrantRetriever, createQdrantRetriever } from "../src/index";

class FakeQdrantClient {
  readonly collections: Array<{ name: string }> = [];
  readonly upserts: unknown[] = [];
  readonly deletions: unknown[] = [];
  readonly creates: Array<{ name: string; size: number; distance: "Cosine" | "Euclid" | "Dot" }> = [];
  readonly searches: unknown[] = [];
  failHealth = false;
  throwNonError = false;
  results: Array<{ id: string; score?: number; payload?: Record<string, unknown> }> = [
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

  async getCollections(): Promise<{ collections: Array<{ name: string }> }> {
    if (this.throwNonError) {
      throw "qdrant-non-error";
    }
    if (this.failHealth) {
      throw new Error("qdrant-down");
    }
    return { collections: this.collections };
  }

  async createCollection(
    name: string,
    config: { vectors: { size: number; distance: "Cosine" | "Euclid" | "Dot" } }
  ): Promise<void> {
    this.collections.push({ name });
    this.creates.push({
      name,
      size: config.vectors.size,
      distance: config.vectors.distance
    });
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

  async search(
    _collection: string,
    request: unknown
  ): Promise<Array<{ id: string; score?: number; payload?: Record<string, unknown> }>> {
    this.searches.push(request);
    return this.results;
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
  test("create helper returns retriever", () => {
    const retriever = createQdrantRetriever({
      client: new FakeQdrantClient() as never,
      collection: "docs",
      vectorSize: 3,
      embed: async () => [0.1, 0.2, 0.3]
    });

    expect(retriever).toBeInstanceOf(QdrantRetriever);
  });

  test("creates collection, upserts, queries and deletes", async () => {
    const client = new FakeQdrantClient();
    const retriever = new QdrantRetriever({
      client: client as never,
      collection: "docs",
      vectorSize: 3,
      distance: "Dot",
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
    expect(client.creates).toEqual([{ name: "docs", size: 3, distance: "Dot" }]);
    expect(client.searches[0]).toEqual({
      vector: [0.1, 0.2, 0.3],
      limit: 5,
      with_payload: true,
      filter: {
        must: [
          {
            key: "namespace",
            match: { value: "default" }
          }
        ]
      }
    });
    expect(client.upserts).toHaveLength(1);
    expect(client.deletions).toEqual([["default:doc-1"]]);
  });

  test("uses defaults without namespace filter and handles sparse payloads", async () => {
    const client = new FakeQdrantClient();
    client.collections.push({ name: "docs" });
    client.results = [
      {
        id: "doc-no-payload"
      }
    ];

    const retriever = new QdrantRetriever({
      client: client as never,
      collection: "docs",
      vectorSize: 3,
      embed: async () => [0.1, 0.2, 0.3]
    });

    const results = await retriever.query({ query: "hello" });
    expect(results).toEqual([
      {
        id: "doc-no-payload",
        content: "",
        source: undefined,
        metadata: undefined,
        score: 0
      }
    ]);
    expect(client.creates).toEqual([]);
    expect(client.searches[0]).toEqual({
      vector: [0.1, 0.2, 0.3],
      limit: 5,
      with_payload: true,
      filter: undefined
    });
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

  test("reports successful health checks and non-Error failures", async () => {
    const healthy = new QdrantRetriever({
      client: new FakeQdrantClient() as never,
      collection: "docs",
      vectorSize: 3,
      embed: async () => [0.1, 0.2, 0.3]
    });
    await expect(healthy.healthCheck()).resolves.toEqual({ ok: true });

    const nonErrorClient = new FakeQdrantClient();
    nonErrorClient.throwNonError = true;
    const unhealthy = new QdrantRetriever({
      client: nonErrorClient as never,
      collection: "docs",
      vectorSize: 3,
      embed: async () => [0.1, 0.2, 0.3]
    });

    await expect(unhealthy.healthCheck()).resolves.toEqual({
      ok: false,
      details: "Qdrant health check failed"
    });
  });
});

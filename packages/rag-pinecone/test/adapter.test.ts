import { describe, expect, test } from "vitest";
import { PineconeRetriever, createPineconeRetriever } from "../src/index";

class FakeNamespace {
  readonly upserts: unknown[] = [];
  readonly deletes: unknown[] = [];
  readonly queries: unknown[] = [];
  matches: Array<{ id: string; score?: number; metadata?: Record<string, unknown> }> | undefined = [
    {
      id: "doc-1",
      score: 0.8,
      metadata: {
        content: "retrieved",
        source: "docs",
        topic: "grammy"
      }
    }
  ];

  async upsert(vectors: unknown): Promise<void> {
    this.upserts.push(vectors);
  }

  async query(request: unknown): Promise<{ matches?: Array<{ id: string; score?: number; metadata?: Record<string, unknown> }> }> {
    this.queries.push(request);
    return {
      matches: this.matches
    };
  }

  async deleteMany(ids: string[]): Promise<void> {
    this.deletes.push(ids);
  }
}

class FakePinecone {
  readonly namespaces = new Map<string, FakeNamespace>();
  readonly selectedNamespaces: string[] = [];
  failHealth = false;
  throwNonError = false;

  index(_name: string): { namespace: (_ns: string) => FakeNamespace } {
    return {
      namespace: (_ns: string) => {
        this.selectedNamespaces.push(_ns);
        const existing = this.namespaces.get(_ns);
        if (existing) {
          return existing;
        }
        const created = new FakeNamespace();
        this.namespaces.set(_ns, created);
        return created;
      }
    };
  }

  async describeIndex(_name: string): Promise<void> {
    if (this.throwNonError) {
      throw "pinecone-non-error";
    }
    if (this.failHealth) {
      throw new Error("pinecone-down");
    }
  }
}

describe("pinecone adapter", () => {
  test("create helper returns retriever", () => {
    const retriever = createPineconeRetriever({
      client: new FakePinecone() as never,
      index: "idx",
      embed: async () => [0.1, 0.2]
    });
    expect(retriever).toBeInstanceOf(PineconeRetriever);
  });

  test("upserts, queries, and deletes vectors", async () => {
    const fake = new FakePinecone();
    const namespaceClient = fake.index("idx").namespace("ns");
    const retriever = new PineconeRetriever({
      client: fake as never,
      index: "idx",
      namespace: "ns",
      embed: async () => [0.1, 0.2]
    });

    await retriever.upsert([
      {
        id: "doc-1",
        content: "hello",
        source: "docs",
        metadata: { category: "a" }
      }
    ]);

    const results = await retriever.query({
      query: "hello",
      topK: 2
    });

    expect(results).toEqual([
      {
        id: "doc-1",
        content: "retrieved",
        source: "docs",
        metadata: {
          content: "retrieved",
          source: "docs",
          topic: "grammy"
        },
        score: 0.8
      }
    ]);

    await retriever.delete(["doc-1"], "delete-ns");
    expect(namespaceClient.upserts).toHaveLength(1);
    expect(namespaceClient.queries).toHaveLength(1);
    expect(fake.selectedNamespaces).toEqual(["ns", "ns", "ns", "delete-ns"]);
    expect(fake.index("idx").namespace("delete-ns").deletes).toEqual([["doc-1"]]);
  });

  test("handles defaults for namespace, topK, score and metadata", async () => {
    const fake = new FakePinecone();
    const defaultNamespaceClient = fake.index("idx").namespace("default");
    defaultNamespaceClient.matches = [
      {
        id: "doc-min"
      }
    ];

    const retriever = new PineconeRetriever({
      client: fake as never,
      index: "idx",
      embed: async () => [0.5]
    });

    await retriever.upsert([
      {
        id: "doc-min",
        content: "hello",
        metadata: {}
      }
    ]);

    const results = await retriever.query({
      query: "hello"
    });

    expect(defaultNamespaceClient.queries[0]).toEqual({
      vector: [0.5],
      topK: 5,
      includeMetadata: true
    });
    expect(results).toEqual([
      {
        id: "doc-min",
        content: "",
        source: undefined,
        metadata: {},
        score: 0
      }
    ]);
  });

  test("returns empty query results when matches are missing", async () => {
    const fake = new FakePinecone();
    fake.index("idx").namespace("default").matches = undefined;

    const retriever = new PineconeRetriever({
      client: fake as never,
      index: "idx",
      embed: async () => [0.1]
    });

    const results = await retriever.query({ query: "q" });
    expect(results).toEqual([]);
  });

  test("reports successful health checks", async () => {
    const retriever = new PineconeRetriever({
      client: new FakePinecone() as never,
      index: "idx",
      embed: async () => [0.1, 0.2]
    });

    await expect(retriever.healthCheck()).resolves.toEqual({
      ok: true
    });
  });

  test("reports health check failures", async () => {
    const fake = new FakePinecone();
    fake.failHealth = true;

    const retriever = new PineconeRetriever({
      client: fake as never,
      index: "idx",
      embed: async () => [0.1, 0.2]
    });

    await expect(retriever.healthCheck()).resolves.toEqual({
      ok: false,
      details: "pinecone-down"
    });
  });

  test("falls back to default health error message for non-Error throws", async () => {
    const fake = new FakePinecone();
    fake.throwNonError = true;

    const retriever = new PineconeRetriever({
      client: fake as never,
      index: "idx",
      embed: async () => [0.1, 0.2]
    });

    await expect(retriever.healthCheck()).resolves.toEqual({
      ok: false,
      details: "Pinecone health check failed"
    });
  });
});

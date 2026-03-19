import { describe, expect, test } from "vitest";
import { PineconeRetriever, createPineconeRetriever } from "../src/index";

class FakeNamespace {
  readonly upserts: unknown[] = [];
  readonly deletes: unknown[] = [];

  async upsert(vectors: unknown): Promise<void> {
    this.upserts.push(vectors);
  }

  async query(): Promise<{ matches: Array<{ id: string; score: number; metadata: Record<string, unknown> }> }> {
    return {
      matches: [
        {
          id: "doc-1",
          score: 0.8,
          metadata: {
            content: "retrieved",
            source: "docs",
            topic: "grammy"
          }
        }
      ]
    };
  }

  async deleteMany(ids: string[]): Promise<void> {
    this.deletes.push(ids);
  }
}

class FakePinecone {
  readonly namespaceClient = new FakeNamespace();
  failHealth = false;

  index(_name: string): { namespace: (_ns: string) => FakeNamespace } {
    return {
      namespace: (_ns: string) => this.namespaceClient
    };
  }

  async describeIndex(_name: string): Promise<void> {
    if (this.failHealth) {
      throw new Error("pinecone-down");
    }
  }
}

describe("pinecone adapter", () => {
  test("exports create function", () => {
    expect(typeof createPineconeRetriever).toBe("function");
  });

  test("upserts, queries, and deletes vectors", async () => {
    const fake = new FakePinecone();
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

    await retriever.delete(["doc-1"]);
    expect(fake.namespaceClient.upserts).toHaveLength(1);
    expect(fake.namespaceClient.deletes).toEqual([["doc-1"]]);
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
});

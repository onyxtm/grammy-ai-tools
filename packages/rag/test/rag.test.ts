import { describe, expect, test } from "vitest";
import {
  InMemoryRetriever,
  SimpleTextChunker,
  createRetriever,
  ragDocumentSchema
} from "../src/index";

describe("RagPipeline", () => {
  test("ingests and retrieves matching context", async () => {
    const pipeline = createRetriever({ retriever: new InMemoryRetriever() });

    await pipeline.ingest([
      {
        id: "doc-1",
        content: "grammY is a Telegram bot framework",
        source: "docs",
        metadata: {}
      },
      {
        id: "doc-2",
        content: "Vercel AI SDK supports streaming text",
        source: "docs",
        metadata: {}
      }
    ]);

    const context = await pipeline.retrieve("telegram framework");

    expect(context.items[0]?.id).toContain("doc-1");
    expect(context.asText).toContain("grammY");
  });

  test("uses chunking and maxContextItems", async () => {
    const retriever = new InMemoryRetriever();
    const pipeline = createRetriever({
      retriever,
      maxContextItems: 1,
      chunker: new SimpleTextChunker(10, 2)
    });

    await pipeline.ingest([
      {
        id: "doc-1",
        content: "01234567890123456789",
        source: "docs",
        metadata: {}
      }
    ]);

    const context = await pipeline.retrieve("0123");
    expect(context.items.length).toBe(1);
    expect(context.items[0]?.id).toContain("doc-1::");
  });

  test("forwards health checks to retriever", async () => {
    const retriever = new InMemoryRetriever();
    const pipeline = createRetriever({ retriever });

    await expect(pipeline.healthCheck()).resolves.toEqual({ ok: true });
  });
});

describe("RAG primitives", () => {
  test("validates rag documents schema", () => {
    expect(() =>
      ragDocumentSchema.parse({
        id: "d1",
        content: "hello"
      })
    ).not.toThrow();
  });

  test("in-memory retriever supports upsert/query/delete", async () => {
    const retriever = new InMemoryRetriever();
    await retriever.upsert([
      {
        id: "a",
        content: "telegram bot framework",
        metadata: {}
      },
      {
        id: "b",
        content: "completely unrelated",
        metadata: {}
      }
    ]);

    const queried = await retriever.query({ query: "telegram framework", topK: 2 });
    expect(queried[0]?.id).toBe("a");

    await retriever.delete(["a"]);
    const afterDelete = await retriever.query({ query: "telegram framework", topK: 2 });
    expect(afterDelete.find((item) => item.id === "a")).toBeUndefined();
  });

  test("returns zero scores for empty tokenized query", async () => {
    const retriever = new InMemoryRetriever();
    await retriever.upsert([{ id: "a", content: "content", metadata: {} }]);

    const result = await retriever.query({ query: "   ", topK: 1 });
    expect(result[0]?.score).toBe(0);
  });
});

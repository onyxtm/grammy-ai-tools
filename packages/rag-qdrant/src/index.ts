import { QdrantClient } from "@qdrant/js-client-rest";
import type { RagDocument, RetrievalQuery, RetrievalResult, Retriever } from "@onyxtm/grammy-ai-rag";

export interface QdrantRetrieverConfig {
  client?: QdrantClient;
  url?: string;
  apiKey?: string;
  collection: string;
  embed: (text: string) => Promise<number[]>;
  vectorSize: number;
  distance?: "Cosine" | "Euclid" | "Dot";
}

export class QdrantRetriever implements Retriever {
  private readonly client: QdrantClient;
  private readonly collection: string;
  private readonly embedFn: (text: string) => Promise<number[]>;
  private readonly vectorSize: number;
  private readonly distance: "Cosine" | "Euclid" | "Dot";
  private initialized = false;

  constructor(config: QdrantRetrieverConfig) {
    this.client =
      config.client ??
      new QdrantClient({
        url: config.url ?? process.env.QDRANT_URL ?? "http://localhost:6333",
        apiKey: config.apiKey
      });
    this.collection = config.collection;
    this.embedFn = config.embed;
    this.vectorSize = config.vectorSize;
    this.distance = config.distance ?? "Cosine";
  }

  async upsert(documents: RagDocument[], namespace = "default"): Promise<void> {
    await this.ensureCollection();

    const points = await Promise.all(
      documents.map(async (document) => ({
        id: `${namespace}:${document.id}`,
        vector: await this.embedFn(document.content),
        payload: {
          namespace,
          content: document.content,
          source: document.source,
          metadata: document.metadata
        }
      }))
    );

    await this.client.upsert(this.collection, {
      wait: true,
      points
    });
  }

  async query(input: RetrievalQuery): Promise<RetrievalResult[]> {
    await this.ensureCollection();
    const vector = await this.embedFn(input.query);

    const results = await this.client.search(this.collection, {
      vector,
      limit: input.topK ?? 5,
      with_payload: true,
      filter: input.namespace
        ? {
            must: [
              {
                key: "namespace",
                match: { value: input.namespace }
              }
            ]
          }
        : undefined
    });

    return results.map((result) => ({
      id: String(result.id),
      content: String(result.payload?.content ?? ""),
      source: result.payload?.source ? String(result.payload.source) : undefined,
      metadata: (result.payload?.metadata as Record<string, unknown> | undefined) ?? undefined,
      score: result.score ?? 0
    }));
  }

  async delete(ids: string[], namespace = "default"): Promise<void> {
    const prefixed = ids.map((id) => `${namespace}:${id}`);
    await this.client.delete(this.collection, {
      wait: true,
      points: prefixed
    });
  }

  async healthCheck(): Promise<{ ok: boolean; details?: string }> {
    try {
      await this.client.getCollections();
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        details: error instanceof Error ? error.message : "Qdrant health check failed"
      };
    }
  }

  private async ensureCollection(): Promise<void> {
    if (this.initialized) {
      return;
    }

    const existing = await this.client.getCollections();
    const exists = existing.collections.some((item) => item.name === this.collection);

    if (!exists) {
      await this.client.createCollection(this.collection, {
        vectors: {
          size: this.vectorSize,
          distance: this.distance
        }
      });
    }

    this.initialized = true;
  }
}

export function createQdrantRetriever(config: QdrantRetrieverConfig): Retriever {
  return new QdrantRetriever(config);
}
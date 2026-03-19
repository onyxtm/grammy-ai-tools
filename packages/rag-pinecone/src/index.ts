import { Pinecone } from "@pinecone-database/pinecone";
import type { RagDocument, RetrievalQuery, RetrievalResult, Retriever } from "@onyxtm/grammy-ai-rag";

export interface PineconeRetrieverConfig {
  client?: Pinecone;
  apiKey?: string;
  index: string;
  namespace?: string;
  embed: (text: string) => Promise<number[]>;
}

export class PineconeRetriever implements Retriever {
  private readonly client: Pinecone;
  private readonly index: string;
  private readonly defaultNamespace?: string;
  private readonly embedFn: (text: string) => Promise<number[]>;

  constructor(config: PineconeRetrieverConfig) {
    this.client = config.client ?? new Pinecone({ apiKey: config.apiKey ?? process.env.PINECONE_API_KEY ?? "" });
    this.index = config.index;
    this.defaultNamespace = config.namespace;
    this.embedFn = config.embed;
  }

  async upsert(documents: RagDocument[], namespace?: string): Promise<void> {
    const index = this.client.index(this.index).namespace(namespace ?? this.defaultNamespace ?? "default");
    const vectors = await Promise.all(
      documents.map(async (document) => ({
        id: document.id,
        values: await this.embedFn(document.content),
        metadata: {
          content: document.content,
          source: document.source ?? "",
          ...document.metadata
        }
      }))
    );

    await index.upsert(vectors);
  }

  async query(input: RetrievalQuery): Promise<RetrievalResult[]> {
    const index = this.client.index(this.index).namespace(input.namespace ?? this.defaultNamespace ?? "default");
    const vector = await this.embedFn(input.query);

    const result = await index.query({
      vector,
      topK: input.topK ?? 5,
      includeMetadata: true
    });

    return (result.matches ?? []).map((match) => ({
      id: match.id,
      content: String(match.metadata?.content ?? ""),
      source: match.metadata?.source ? String(match.metadata.source) : undefined,
      metadata: (match.metadata ?? {}) as Record<string, unknown>,
      score: match.score ?? 0
    }));
  }

  async delete(ids: string[], namespace?: string): Promise<void> {
    const index = this.client.index(this.index).namespace(namespace ?? this.defaultNamespace ?? "default");
    await index.deleteMany(ids);
  }

  async healthCheck(): Promise<{ ok: boolean; details?: string }> {
    try {
      await this.client.describeIndex(this.index);
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        details: error instanceof Error ? error.message : "Pinecone health check failed"
      };
    }
  }
}

export function createPineconeRetriever(config: PineconeRetrieverConfig): Retriever {
  return new PineconeRetriever(config);
}
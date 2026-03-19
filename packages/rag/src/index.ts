import { z } from "zod";

export const ragDocumentSchema = z.object({
  id: z.string(),
  source: z.string().optional(),
  content: z.string(),
  metadata: z.record(z.string(), z.unknown()).default({})
});

export type RagDocument = z.infer<typeof ragDocumentSchema>;

export interface RetrievalResult {
  id: string;
  content: string;
  score: number;
  source?: string;
  metadata?: Record<string, unknown>;
}

export interface RetrievalQuery {
  query: string;
  topK?: number;
  namespace?: string;
  filters?: Record<string, unknown>;
}

export interface Retriever {
  upsert(documents: RagDocument[], namespace?: string): Promise<void>;
  query(input: RetrievalQuery): Promise<RetrievalResult[]>;
  delete(ids: string[], namespace?: string): Promise<void>;
  healthCheck(): Promise<{ ok: boolean; details?: string }>;
}

export interface TextChunker {
  chunk(text: string): string[];
}

export interface RagPipelineConfig {
  retriever: Retriever;
  chunker?: TextChunker;
  maxContextItems?: number;
}

export interface RagContextItem {
  id: string;
  content: string;
  score: number;
  source?: string;
}

export interface RagContext {
  items: RagContextItem[];
  asText: string;
}

export class SimpleTextChunker implements TextChunker {
  constructor(private readonly chunkSize = 1_500, private readonly overlap = 150) {}

  chunk(text: string): string[] {
    if (text.length <= this.chunkSize) {
      return [text];
    }

    const chunks: string[] = [];
    let cursor = 0;

    while (cursor < text.length) {
      const end = Math.min(cursor + this.chunkSize, text.length);
      chunks.push(text.slice(cursor, end));
      cursor = Math.max(end - this.overlap, cursor + 1);
    }

    return chunks;
  }
}

export class RagPipeline {
  private readonly maxContextItems: number;

  constructor(private readonly config: RagPipelineConfig) {
    this.maxContextItems = config.maxContextItems ?? 5;
  }

  async ingest(documents: RagDocument[], namespace?: string): Promise<void> {
    const chunker = this.config.chunker ?? new SimpleTextChunker();
    const expandedDocs = documents.flatMap((document) => {
      ragDocumentSchema.parse(document);

      const chunks = chunker.chunk(document.content);
      return chunks.map((content, index) => ({
        id: `${document.id}::${index}`,
        source: document.source,
        content,
        metadata: {
          ...document.metadata,
          parentId: document.id,
          chunkIndex: index
        }
      }));
    });

    await this.config.retriever.upsert(expandedDocs, namespace);
  }

  async retrieve(query: string, namespace?: string): Promise<RagContext> {
    const items = await this.config.retriever.query({
      query,
      namespace,
      topK: this.maxContextItems
    });

    const limited = items.slice(0, this.maxContextItems).map((item) => ({
      id: item.id,
      content: item.content,
      score: item.score,
      source: item.source
    }));

    const asText = limited
      .map((item, index) => `[${index + 1}] ${item.content}${item.source ? ` (source: ${item.source})` : ""}`)
      .join("\n\n");

    return {
      items: limited,
      asText
    };
  }

  async healthCheck(): Promise<{ ok: boolean; details?: string }> {
    return this.config.retriever.healthCheck();
  }
}

export function createRetriever(config: RagPipelineConfig): RagPipeline {
  return new RagPipeline(config);
}

export class InMemoryRetriever implements Retriever {
  private readonly docs = new Map<string, RagDocument>();

  async upsert(documents: RagDocument[], namespace?: string): Promise<void> {
    void namespace;
    for (const doc of documents) {
      this.docs.set(doc.id, doc);
    }
  }

  async query(input: RetrievalQuery): Promise<RetrievalResult[]> {
    const query = input.query.toLowerCase();
    const topK = input.topK ?? 5;

    const scored = [...this.docs.values()].map((doc) => {
      const haystack = `${doc.content} ${doc.source ?? ""}`.toLowerCase();
      const score = overlapScore(query, haystack);
      return {
        id: doc.id,
        content: doc.content,
        score,
        source: doc.source,
        metadata: doc.metadata
      };
    });

    return scored.sort((a, b) => b.score - a.score).slice(0, topK);
  }

  async delete(ids: string[], namespace?: string): Promise<void> {
    void namespace;
    for (const id of ids) {
      this.docs.delete(id);
    }
  }

  async healthCheck(): Promise<{ ok: boolean; details?: string }> {
    return { ok: true };
  }
}

function overlapScore(query: string, haystack: string): number {
  const tokens = query.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return 0;
  }

  const matches = tokens.reduce((count, token) => count + (haystack.includes(token) ? 1 : 0), 0);
  return matches / tokens.length;
}

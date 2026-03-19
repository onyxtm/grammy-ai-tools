import { randomUUID } from "node:crypto";
import { generateText, streamText, tool } from "ai";
import type { Context } from "grammy";
import type { ProviderRouter } from "@onyxtm/grammy-ai-providers";
import { SessionConcurrencyLimiter, SessionRateLimiter, InMemoryIdempotencyStore } from "./limits";
import { createMemoryAdapter } from "./memory";
import { extractMultimodalInput } from "./multimodal";
import { createObservability } from "./observability";
import { createSafetyGuard } from "./safety";
import { createToolRegistry, type ToolRegistry } from "./tools";
import type {
  AiHealthReport,
  AiRuntime,
  ChatRequest,
  ChatResponse,
  GrammyAiPluginConfig,
  MemoryAdapter,
  MemoryMessage,
  MemorySession,
  StreamChatRequest,
  StreamChatResponse
} from "./types";

interface RuntimeEngineDependencies<C extends Context> {
  ctx: C;
  sessionId: string;
  config: GrammyAiPluginConfig<C>;
  providerRouter: ProviderRouter;
  memory: MemoryAdapter;
  tools: ToolRegistry;
  rateLimiter: SessionRateLimiter;
  concurrencyLimiter: SessionConcurrencyLimiter;
  idempotency: InMemoryIdempotencyStore;
}

export class RuntimeEngine<C extends Context> implements AiRuntime {
  private readonly safety;
  private readonly observability;

  constructor(private readonly deps: RuntimeEngineDependencies<C>) {
    this.safety = createSafetyGuard(deps.config.safety);
    this.observability = createObservability(deps.config.observability);
  }

  async chat(request: ChatRequest): Promise<ChatResponse> {
    return this.deps.concurrencyLimiter.withSessionLock(this.deps.sessionId, async () => {
      this.deps.rateLimiter.assertWithinLimit(this.deps.sessionId);
      const requestId = randomUUID();

      const existing = request.idempotencyKey
        ? this.deps.idempotency.get(this.idempotencyKey(request.idempotencyKey))
        : undefined;

      if (existing) {
        return existing;
      }

      const input = await this.prepareInput(request.prompt);
      await this.safety.checkInput({ text: input, sessionId: this.deps.sessionId });

      const session = await this.deps.memory.getSession(this.deps.sessionId);
      const promptWithRag = await this.injectRag(input, request.ragQuery ?? input);

      const selectedTools = this.deps.tools.list({
        chatId: this.deps.ctx.chat?.id,
        names: request.tools
      });

      const toolCalls: ChatResponse["toolCalls"] = [];
      const aiTools = Object.fromEntries(
        selectedTools.map((entry) => [
          entry.name,
          tool({
            description: entry.description,
            inputSchema: entry.inputSchema,
            execute: async (args: unknown) => {
              const result = await this.deps.tools.execute(entry.name, args, {
                ctx: this.deps.ctx,
                sessionId: this.deps.sessionId,
                requestId
              });
              toolCalls?.push({ name: entry.name, args, result });
              this.observability.emit({
                type: "tool",
                requestId,
                sessionId: this.deps.sessionId,
                toolName: entry.name
              });
              return result;
            }
          })
        ])
      );

      const start = Date.now();
      const response = await this.deps.providerRouter.withFallback(async (target) => {
        const messages = this.toModelMessages(session, promptWithRag);

        return generateText({
          model: target.model() as never,
          messages: messages as never,
          system: request.systemPrompt,
          tools: Object.keys(aiTools).length > 0 ? aiTools : undefined
        });
      });

      const elapsedMs = Date.now() - start;
      let text = response.value.text;
      text = await this.safety.checkOutput({ text, sessionId: this.deps.sessionId });

      const result: ChatResponse = {
        text,
        provider: response.provider,
        usage: {
          inputTokens: (response.value.usage as { inputTokens?: number } | undefined)?.inputTokens,
          outputTokens: (response.value.usage as { outputTokens?: number } | undefined)?.outputTokens,
          totalTokens: (response.value.usage as { totalTokens?: number } | undefined)?.totalTokens
        },
        toolCalls
      };

      await this.persistConversation(session, {
        role: "user",
        content: promptWithRag,
        timestamp: Date.now()
      }, {
        role: "assistant",
        content: text,
        timestamp: Date.now(),
        metadata: { provider: result.provider }
      });

      this.observability.emit({
        type: "prompt",
        requestId,
        sessionId: this.deps.sessionId,
        provider: response.provider,
        prompt: promptWithRag
      });

      this.observability.emit({
        type: "latency",
        requestId,
        sessionId: this.deps.sessionId,
        provider: response.provider,
        elapsedMs
      });

      this.observability.emit({
        type: "token",
        requestId,
        sessionId: this.deps.sessionId,
        provider: response.provider,
        tokens: result.usage?.totalTokens
      });

      if (request.idempotencyKey) {
        this.deps.idempotency.set(this.idempotencyKey(request.idempotencyKey), result);
      }

      return result;
    });
  }

  async streamChat(request: StreamChatRequest): Promise<StreamChatResponse> {
    return this.deps.concurrencyLimiter.withSessionLock(this.deps.sessionId, async () => {
      this.deps.rateLimiter.assertWithinLimit(this.deps.sessionId);
      const requestId = randomUUID();
      const input = await this.prepareInput(request.prompt);
      await this.safety.checkInput({ text: input, sessionId: this.deps.sessionId });

      const session = await this.deps.memory.getSession(this.deps.sessionId);
      const promptWithRag = await this.injectRag(input, request.ragQuery ?? input);

      const selectedTools = this.deps.tools.list({
        chatId: this.deps.ctx.chat?.id,
        names: request.tools
      });

      const aiTools = Object.fromEntries(
        selectedTools.map((entry) => [
          entry.name,
          tool({
            description: entry.description,
            inputSchema: entry.inputSchema,
            execute: async (args: unknown) =>
              this.deps.tools.execute(entry.name, args, {
                ctx: this.deps.ctx,
                sessionId: this.deps.sessionId,
                requestId
              })
          })
        ])
      );

      const start = Date.now();
      const response = await this.deps.providerRouter.withFallback(async (target) => {
        const stream = streamText({
          model: target.model() as never,
          messages: this.toModelMessages(session, promptWithRag) as never,
          system: request.systemPrompt,
          tools: Object.keys(aiTools).length > 0 ? aiTools : undefined
        }) as unknown as { textStream: AsyncIterable<string>; usage?: unknown };

        return stream;
      });

      let fullText = "";
      for await (const chunk of response.value.textStream) {
        fullText += chunk;
        await request.onToken?.(chunk);
      }

      fullText = await this.safety.checkOutput({ text: fullText, sessionId: this.deps.sessionId });
      await this.persistConversation(session, {
        role: "user",
        content: promptWithRag,
        timestamp: Date.now()
      }, {
        role: "assistant",
        content: fullText,
        timestamp: Date.now(),
        metadata: { provider: response.provider }
      });

      this.observability.emit({
        type: "latency",
        requestId,
        sessionId: this.deps.sessionId,
        provider: response.provider,
        elapsedMs: Date.now() - start
      });

      return {
        provider: response.provider,
        text: fullText,
        usage: {
          totalTokens: (response.value.usage as { totalTokens?: number } | undefined)?.totalTokens,
          inputTokens: (response.value.usage as { inputTokens?: number } | undefined)?.inputTokens,
          outputTokens: (response.value.usage as { outputTokens?: number } | undefined)?.outputTokens
        }
      };
    });
  }

  async clearMemory(): Promise<void> {
    await this.deps.memory.clearSession(this.deps.sessionId);
  }

  async getMemory(): Promise<MemorySession> {
    return this.deps.memory.getSession(this.deps.sessionId);
  }

  async health(): Promise<AiHealthReport> {
    const memory = await this.deps.memory.healthCheck();
    const rag = this.deps.config.rag ? await this.deps.config.rag.healthCheck() : undefined;

    return {
      memory,
      rag,
      providers: {
        ok: this.deps.providerRouter.getTargets().length > 0,
        details: this.deps.providerRouter.getTargets().map((target) => target.name).join(",")
      }
    };
  }

  private async prepareInput(input: string): Promise<string> {
    const multimodal = await extractMultimodalInput(this.deps.ctx, this.deps.config.multimodal);
    if (multimodal.combined) {
      return multimodal.combined;
    }

    return input;
  }

  private async injectRag(prompt: string, query: string): Promise<string> {
    if (!this.deps.config.rag) {
      return prompt;
    }

    const ragContext = await this.deps.config.rag.retrieve(query, this.deps.sessionId);
    if (!ragContext.items.length) {
      return prompt;
    }

    return `${prompt}\n\nRetrieved context:\n${ragContext.asText}`;
  }

  private async persistConversation(
    existing: MemorySession,
    userMessage: MemoryMessage,
    assistantMessage: MemoryMessage
  ): Promise<void> {
    const maxMessages = this.deps.config.retention?.maxMessages ?? 30;
    const messages = [...existing.messages, userMessage, assistantMessage];
    const trimmed = messages.slice(-maxMessages);

    await this.deps.memory.setSession({
      sessionId: this.deps.sessionId,
      messages: trimmed
    });
  }

  private toModelMessages(session: MemorySession, prompt: string): Array<{ role: string; content: string }> {
    const history = session.messages.map((message) => ({
      role: message.role,
      content: message.content
    }));

    history.push({
      role: "user",
      content: prompt
    });

    return history;
  }

  private idempotencyKey(key: string): string {
    return `${this.deps.sessionId}:${key}`;
  }
}

export function createRuntimeEngine<C extends Context>(
  ctx: C,
  config: GrammyAiPluginConfig<C>,
  dependencies?: {
    memory?: MemoryAdapter;
    tools?: ToolRegistry;
    rateLimiter?: SessionRateLimiter;
    concurrencyLimiter?: SessionConcurrencyLimiter;
    idempotency?: InMemoryIdempotencyStore;
  }
): RuntimeEngine<C> {
  const memory = createMemoryAdapter(dependencies?.memory ?? config.memory);
  const tools = dependencies?.tools ?? createToolRegistry();

  return new RuntimeEngine({
    ctx,
    sessionId: config.sessionResolver?.(ctx) ?? defaultSessionResolver(ctx),
    config,
    providerRouter: config.providerRouter,
    memory,
    tools,
    rateLimiter: dependencies?.rateLimiter ?? new SessionRateLimiter(config.limits),
    concurrencyLimiter:
      dependencies?.concurrencyLimiter ?? new SessionConcurrencyLimiter(config.limits),
    idempotency: dependencies?.idempotency ?? new InMemoryIdempotencyStore()
  });
}

function defaultSessionResolver(ctx: Context): string {
  if (ctx.chat?.id !== undefined) {
    return String(ctx.chat.id);
  }

  if (ctx.from?.id !== undefined) {
    return `user:${ctx.from.id}`;
  }

  return "global";
}

import type { Context, MiddlewareFn } from "grammy";
import { SessionConcurrencyLimiter, SessionRateLimiter, InMemoryIdempotencyStore } from "./limits";
import { createMemoryAdapter } from "./memory";
import { createRuntimeEngine } from "./runtime";
import { createToolRegistry, type AnyToolDefinition, type ToolRegistry } from "./tools";
import type {
  AiFlavor,
  AiRuntime,
  GrammyAiPlugin,
  GrammyAiPluginConfig,
  MemoryAdapter
} from "./types";

class GrammyAiPluginImpl<C extends Context> implements GrammyAiPlugin<C> {
  readonly config: GrammyAiPluginConfig<C>;

  private readonly memory: MemoryAdapter;
  private readonly tools: ToolRegistry;
  private readonly rateLimiter: SessionRateLimiter;
  private readonly concurrencyLimiter: SessionConcurrencyLimiter;
  private readonly idempotency: InMemoryIdempotencyStore;

  constructor(config: GrammyAiPluginConfig<C>, initialTools: AnyToolDefinition[] = []) {
    this.config = config;
    this.memory = createMemoryAdapter(config.memory);
    this.tools = createToolRegistry(initialTools);
    this.rateLimiter = new SessionRateLimiter(config.limits);
    this.concurrencyLimiter = new SessionConcurrencyLimiter(config.limits);
    this.idempotency = new InMemoryIdempotencyStore();
  }

  middleware(): MiddlewareFn<AiFlavor<C>> {
    return async (ctx, next) => {
      (ctx as AiFlavor<C>).ai = this.runtime(ctx as C);
      await next();
    };
  }

  runtime(ctx: C): AiRuntime {
    return createRuntimeEngine(ctx, this.config, {
      memory: this.memory,
      tools: this.tools,
      rateLimiter: this.rateLimiter,
      concurrencyLimiter: this.concurrencyLimiter,
      idempotency: this.idempotency
    });
  }

  registerTool(tool: AnyToolDefinition): void {
    this.tools.register(tool);
  }

  registerTools(tools: AnyToolDefinition[]): void {
    this.tools.registerMany(tools);
  }

  getToolRegistry(): ToolRegistry {
    return this.tools;
  }
}

export function createGrammyAi<C extends Context>(
  config: GrammyAiPluginConfig<C>,
  tools: AnyToolDefinition[] = []
): GrammyAiPlugin<C> & {
  registerTool: (tool: AnyToolDefinition) => void;
  registerTools: (toolSet: AnyToolDefinition[]) => void;
  getToolRegistry: () => ToolRegistry;
} {
  return new GrammyAiPluginImpl(config, tools);
}

export function grammyAiMiddleware<C extends Context>(
  plugin: GrammyAiPlugin<C>
): MiddlewareFn<AiFlavor<C>> {
  return plugin.middleware();
}

export function sessionResolverFromChat<C extends Context>(ctx: C): string {
  if (ctx.chat?.id !== undefined) {
    return String(ctx.chat.id);
  }

  if (ctx.from?.id !== undefined) {
    return `user:${ctx.from.id}`;
  }

  return "global";
}

export function sessionResolverFromConversation<C extends Context>(
  prefix = "conv"
): (ctx: C) => string {
  return (ctx) => {
    if (ctx.chat?.id !== undefined && ctx.from?.id !== undefined) {
      return `${prefix}:${ctx.chat.id}:${ctx.from.id}`;
    }

    return sessionResolverFromChat(ctx);
  };
}

export function runnerSafeMiddleware<C extends Context>(
  plugin: GrammyAiPlugin<C>
): MiddlewareFn<AiFlavor<C>> {
  const middleware = plugin.middleware();

  return async (ctx, next) => {
    await middleware(ctx, async () => Promise.resolve());
    await next();
  };
}

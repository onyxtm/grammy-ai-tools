import { Bot, type Context } from "grammy";
import {
  type AiFlavor,
  createGrammyAi,
  grammyAiMiddleware
} from "@onyxtm/grammy-ai";
import {
  anthropicPreset,
  createProviderRouter,
  openaiPreset
} from "@onyxtm/grammy-ai-providers";

type BotContext = AiFlavor<Context>;

export function buildScenario() {
  return {
    name: "08-failover-retry-observability",
    description: "Routes traffic with retries/fallbacks and emits observability events"
  };
}

export function createBot() {
  const bot = new Bot<BotContext>(process.env.BOT_TOKEN ?? "");

  const plugin = createGrammyAi<Context>({
    providerRouter: createProviderRouter({
      primary: openaiPreset({ model: "gpt-4o-mini", maxRetries: 1 }),
      fallbacks: [anthropicPreset({ model: "claude-3-5-haiku-latest", maxRetries: 1 })],
      retry: { attempts: 1, baseDelayMs: 100, maxDelayMs: 500 }
    }),
    observability: {
      logger: (event) => {
        console.log(JSON.stringify(event));
      }
    },
    limits: {
      requestsPerMinute: 20,
      maxConcurrentPerSession: 1
    }
  });

  bot.use(grammyAiMiddleware(plugin));

  bot.command("health", async (ctx) => {
    const health = await ctx.ai.health();
    await ctx.reply(JSON.stringify(health, null, 2));
  });

  bot.command("resilient", async (ctx) => {
    const result = await ctx.ai.chat({
      prompt: ctx.match.trim() || "Give me resilient bot architecture tips",
      idempotencyKey: `resilient:${ctx.msg?.message_id ?? Date.now()}`
    });

    await ctx.reply(result.text);
  });

  return bot;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createBot().start();
}

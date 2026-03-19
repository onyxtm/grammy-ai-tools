import { Bot, type Context } from "grammy";
import {
  type AiFlavor,
  createGrammyAi,
  grammyAiMiddleware
} from "@onyxtm/grammy-ai";
import { createProviderRouter, openaiPreset } from "@onyxtm/grammy-ai-providers";
import { createRedisMemoryAdapter } from "@onyxtm/grammy-ai-storage-redis";

type BotContext = AiFlavor<Context>;

export function buildScenario() {
  return {
    name: "04-memory-session",
    description: "Persists chat history in Redis-backed memory adapter"
  };
}

export function createBot() {
  const bot = new Bot<BotContext>(process.env.BOT_TOKEN ?? "");

  const plugin = createGrammyAi<Context>({
    providerRouter: createProviderRouter({
      primary: openaiPreset({ model: "gpt-4o-mini" })
    }),
    memory: createRedisMemoryAdapter({
      url: process.env.REDIS_URL,
      ttlSeconds: 24 * 60 * 60
    }),
    retention: {
      maxMessages: 40
    }
  });

  bot.use(grammyAiMiddleware(plugin));

  bot.command("memory", async (ctx) => {
    const result = await ctx.ai.chat({
      prompt: ctx.match.trim() || "Remember that my favorite language is TypeScript"
    });

    await ctx.reply(result.text);
  });

  bot.command("forget", async (ctx) => {
    await ctx.ai.clearMemory();
    await ctx.reply("Memory cleared for this chat.");
  });

  return bot;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createBot().start();
}

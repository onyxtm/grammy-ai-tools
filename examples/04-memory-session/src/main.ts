import { Bot } from "grammy";
import { createGrammyAi, grammyAiMiddleware } from "@onyxtm/grammy-ai";
import { createProviderRouter, openaiPreset } from "@onyxtm/grammy-ai-providers";
import { createRedisMemoryAdapter } from "@onyxtm/grammy-ai-storage-redis";

export function buildScenario() {
  return {
    name: "04-memory-session",
    description: "Persists chat history in Redis-backed memory adapter"
  };
}

export function createBot() {
  const bot = new Bot(process.env.BOT_TOKEN ?? "");

  const plugin = createGrammyAi({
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

  bot.use(grammyAiMiddleware(plugin) as never);

  bot.command("memory", async (ctx) => {
    const result = await (ctx as any).ai.chat({
      prompt: ctx.match.trim() || "Remember that my favorite language is TypeScript"
    });

    await ctx.reply(result.text);
  });

  bot.command("forget", async (ctx) => {
    await (ctx as any).ai.clearMemory();
    await ctx.reply("Memory cleared for this chat.");
  });

  return bot;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createBot().start();
}
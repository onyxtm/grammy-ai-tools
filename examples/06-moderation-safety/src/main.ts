import { Bot } from "grammy";
import { createGrammyAi, grammyAiMiddleware } from "@onyxtm/grammy-ai";
import { createProviderRouter, openaiPreset } from "@onyxtm/grammy-ai-providers";

export function buildScenario() {
  return {
    name: "06-moderation-safety",
    description: "Enforces input/output moderation and prompt-injection protections"
  };
}

export function createBot() {
  const bot = new Bot(process.env.BOT_TOKEN ?? "");

  const plugin = createGrammyAi({
    providerRouter: createProviderRouter({
      primary: openaiPreset({ model: "gpt-4o-mini" })
    }),
    safety: {
      blockedPatterns: [/password/i, /credit\s*card/i],
      moderation: async ({ text }) => ({
        allowed: !text.toLowerCase().includes("self-harm"),
        reason: "Policy blocked content"
      })
    }
  });

  bot.use(grammyAiMiddleware(plugin) as never);

  bot.command("safe", async (ctx) => {
    const result = await (ctx as any).ai.chat({
      prompt: ctx.match.trim() || "Share secure coding tips"
    });

    await ctx.reply(result.text);
  });

  return bot;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createBot().start();
}
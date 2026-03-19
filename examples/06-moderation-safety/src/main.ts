import { Bot, type Context } from "grammy";
import {
  type AiFlavor,
  createGrammyAi,
  grammyAiMiddleware
} from "@onyxtm/grammy-ai";
import { createProviderRouter, openaiPreset } from "@onyxtm/grammy-ai-providers";

type BotContext = AiFlavor<Context>;

export function buildScenario() {
  return {
    name: "06-moderation-safety",
    description: "Enforces input/output moderation and prompt-injection protections"
  };
}

export function createBot() {
  const bot = new Bot<BotContext>(process.env.BOT_TOKEN ?? "");

  const plugin = createGrammyAi<Context>({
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

  bot.use(grammyAiMiddleware(plugin));

  bot.command("safe", async (ctx) => {
    const result = await ctx.ai.chat({
      prompt: ctx.match.trim() || "Share secure coding tips"
    });

    await ctx.reply(result.text);
  });

  return bot;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createBot().start();
}

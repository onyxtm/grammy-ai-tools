import { Bot } from "grammy";
import { createGrammyAi, grammyAiMiddleware } from "@onyxtm/grammy-ai";
import { createProviderRouter, openaiPreset } from "@onyxtm/grammy-ai-providers";

export function buildScenario() {
  return {
    name: "01-basic-chat",
    description: "Minimal chat-completion bot using @onyxtm/grammy-ai"
  };
}

export function createBot() {
  const bot = new Bot(process.env.BOT_TOKEN ?? "");

  const plugin = createGrammyAi({
    providerRouter: createProviderRouter({
      primary: openaiPreset({ model: "gpt-4o-mini" })
    })
  });

  bot.use(grammyAiMiddleware(plugin) as never);

  bot.command("ai", async (ctx) => {
    const response = await (ctx as any).ai.chat({
      prompt: ctx.match.trim() || "Say hi to this user"
    });

    await ctx.reply(response.text);
  });

  return bot;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createBot().start();
}
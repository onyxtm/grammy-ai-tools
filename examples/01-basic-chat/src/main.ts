import { Bot, type Context } from "grammy";
import {
  createGrammyAi,
  grammyAiMiddleware,
  type AiFlavor
} from "@onyxtm/grammy-ai";
import { createProviderRouter, openaiPreset } from "@onyxtm/grammy-ai-providers";

type BotContext = AiFlavor<Context>;

export function buildScenario() {
  return {
    name: "01-basic-chat",
    description: "Minimal chat-completion bot using @onyxtm/grammy-ai"
  };
}

export function createBot() {
  const bot = new Bot<BotContext>(process.env.BOT_TOKEN ?? "");

  const plugin = createGrammyAi<Context>({
    providerRouter: createProviderRouter({
      primary: openaiPreset({ model: "gpt-4o-mini" })
    })
  });

  bot.use(grammyAiMiddleware(plugin));

  bot.command("ai", async (ctx) => {
    const response = await ctx.ai.chat({
      prompt: ctx.match.trim() || "Say hi to this user"
    });

    await ctx.reply(response.text);
  });

  return bot;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createBot().start();
}

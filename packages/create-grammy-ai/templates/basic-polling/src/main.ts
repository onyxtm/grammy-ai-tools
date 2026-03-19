import { Bot } from "grammy";
import { createGrammyAi, grammyAiMiddleware } from "@onyxtm/grammy-ai";
import { createProviderRouter, openaiPreset } from "@onyxtm/grammy-ai-providers";

const bot = new Bot(process.env.BOT_TOKEN ?? "");

const ai = createGrammyAi({
  providerRouter: createProviderRouter({
    primary: openaiPreset({ model: "gpt-4o-mini" })
  })
});

bot.use(grammyAiMiddleware(ai));

bot.command("ai", async (ctx) => {
  const prompt = ctx.match.trim();
  const response = await (ctx as any).ai.chat({ prompt: prompt || "Say hi" });
  await ctx.reply(response.text);
});

bot.start();
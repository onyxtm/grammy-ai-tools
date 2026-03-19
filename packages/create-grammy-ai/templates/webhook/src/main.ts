import { Bot, webhookCallback } from "grammy";
import { createServer } from "node:http";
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
  const response = await (ctx as any).ai.chat({ prompt: ctx.match.trim() || "Say hi" });
  await ctx.reply(response.text);
});

const server = createServer(webhookCallback(bot, "http"));
server.listen(Number(process.env.PORT ?? 3000));
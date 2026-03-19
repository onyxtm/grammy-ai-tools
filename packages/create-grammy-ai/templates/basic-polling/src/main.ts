import { Bot, type Context } from "grammy";
import {
  createGrammyAi,
  grammyAiMiddleware,
  type AiFlavor
} from "@onyxtm/grammy-ai";
import { createProviderRouter, openaiPreset } from "@onyxtm/grammy-ai-providers";

type BotContext = AiFlavor<Context>;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const bot = new Bot<BotContext>(requireEnv("BOT_TOKEN"));

const plugin = createGrammyAi<Context>({
  providerRouter: createProviderRouter({
    primary: openaiPreset({ model: "gpt-4o-mini" })
  })
});

bot.use(grammyAiMiddleware(plugin));

bot.command("ai", async (ctx) => {
  const prompt = ctx.match.trim() || "Say hi";
  const response = await ctx.ai.chat({ prompt });
  await ctx.reply(response.text);
});

bot.catch((error) => {
  console.error("Bot error:", error.error);
});

async function start(): Promise<void> {
  await bot.start();
}

void start();

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => bot.stop());
}

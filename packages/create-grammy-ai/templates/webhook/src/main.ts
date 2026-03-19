import { Bot, webhookCallback, type Context } from "grammy";
import { createServer } from "node:http";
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

const webhook = webhookCallback(bot, "http");
const server = createServer((req, res) => {
  if (req.method === "GET" && req.url === "/healthz") {
    res.statusCode = 200;
    res.end("ok");
    return;
  }

  if (req.method === "POST" && req.url === "/") {
    void webhook(req, res);
    return;
  }

  res.statusCode = 404;
  res.end("not found");
});

const port = Number(process.env.PORT ?? 3000);
server.listen(port, () => {
  console.log(`Webhook server listening on :${port}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    server.close(() => {
      process.exit(0);
    });
  });
}

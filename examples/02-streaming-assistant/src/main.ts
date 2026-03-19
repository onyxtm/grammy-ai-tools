import { Bot, type Context } from "grammy";
import {
  type AiFlavor,
  createGrammyAi,
  createTelegramStreamer,
  grammyAiMiddleware
} from "@onyxtm/grammy-ai";
import { createProviderRouter, openaiPreset } from "@onyxtm/grammy-ai-providers";

type BotContext = AiFlavor<Context>;

export function buildScenario() {
  return {
    name: "02-streaming-assistant",
    description: "Streams tokens into Telegram by editing one message"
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

  bot.command("stream", async (ctx) => {
    const streamer = await createTelegramStreamer(ctx, {
      initialText: "Thinking...",
      updateIntervalMs: 500
    });

    const result = await ctx.ai.streamChat({
      prompt: ctx.match.trim() || "Explain grammY middleware in 5 bullets",
      onToken: async (token: string) => {
        await streamer.push(token);
      }
    });

    await streamer.finalize(result.text);
  });

  return bot;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createBot().start();
}

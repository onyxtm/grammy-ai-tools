import { Bot } from "grammy";
import { createGrammyAi, grammyAiMiddleware } from "@onyxtm/grammy-ai";
import { createProviderRouter, openaiPreset } from "@onyxtm/grammy-ai-providers";

export function buildScenario() {
  return {
    name: "07-multimodal-voice-image",
    description: "Combines text, voice transcription, and image description into prompts"
  };
}

export function createBot() {
  const bot = new Bot(process.env.BOT_TOKEN ?? "");

  const plugin = createGrammyAi({
    providerRouter: createProviderRouter({
      primary: openaiPreset({ model: "gpt-4o-mini" })
    }),
    multimodal: {
      transcribeVoice: async (fileId) => `Transcribed voice (${fileId})`,
      describeImage: async (fileId) => `Image description (${fileId})`
    }
  });

  bot.use(grammyAiMiddleware(plugin) as never);

  bot.command("multi", async (ctx) => {
    const result = await (ctx as any).ai.chat({
      prompt: ctx.match.trim() || "Analyze attached voice/image and summarize"
    });

    await ctx.reply(result.text);
  });

  return bot;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createBot().start();
}
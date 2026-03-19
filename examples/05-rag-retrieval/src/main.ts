import { Bot, type Context } from "grammy";
import {
  type AiFlavor,
  createGrammyAi,
  grammyAiMiddleware
} from "@onyxtm/grammy-ai";
import { createProviderRouter, openaiPreset } from "@onyxtm/grammy-ai-providers";
import { InMemoryRetriever, createRetriever } from "@onyxtm/grammy-ai-rag";

type BotContext = AiFlavor<Context>;

export function buildScenario() {
  return {
    name: "05-rag-retrieval",
    description: "Injects retrieved context from RAG pipeline before generation"
  };
}

export async function createBot() {
  const retriever = createRetriever({ retriever: new InMemoryRetriever() });

  await retriever.ingest([
    {
      id: "doc-1",
      content: "grammY has middleware and plugin architecture",
      source: "knowledge-base",
      metadata: {}
    },
    {
      id: "doc-2",
      content: "Vercel AI SDK supports tool calling and streaming",
      source: "knowledge-base",
      metadata: {}
    }
  ]);

  const bot = new Bot<BotContext>(process.env.BOT_TOKEN ?? "");

  const plugin = createGrammyAi<Context>({
    providerRouter: createProviderRouter({
      primary: openaiPreset({ model: "gpt-4o-mini" })
    }),
    rag: retriever
  });

  bot.use(grammyAiMiddleware(plugin));

  bot.command("rag", async (ctx) => {
    const prompt = ctx.match.trim() || "How do I build streaming middleware?";
    const result = await ctx.ai.chat({
      prompt,
      ragQuery: prompt
    });

    await ctx.reply(result.text);
  });

  return bot;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createBot().then((bot) => bot.start());
}

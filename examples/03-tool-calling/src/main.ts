import { z } from "zod";
import { Bot, type Context } from "grammy";
import {
  type AiFlavor,
  createGrammyAi,
  createToolRegistry,
  defineTool,
  grammyAiMiddleware
} from "@onyxtm/grammy-ai";
import { createProviderRouter, openaiPreset } from "@onyxtm/grammy-ai-providers";

type BotContext = AiFlavor<Context>;

export function buildScenario() {
  return {
    name: "03-tool-calling",
    description: "Registers typed local tools and enables AI tool execution"
  };
}

export function createBot() {
  const bot = new Bot<BotContext>(process.env.BOT_TOKEN ?? "");

  const plugin = createGrammyAi<Context>({
    providerRouter: createProviderRouter({
      primary: openaiPreset({ model: "gpt-4o-mini" })
    })
  });

  const tools = createToolRegistry();
  tools.register(
    defineTool({
      name: "weather",
      description: "Fetch weather for a city",
      inputSchema: z.object({ city: z.string() }),
      execute: async ({ city }) => `Weather in ${city}: 23C, clear sky`
    })
  );

  plugin.getToolRegistry().registerMany(tools.list());

  bot.use(grammyAiMiddleware(plugin));

  bot.command("tool", async (ctx) => {
    const result = await ctx.ai.chat({
      prompt: ctx.match.trim() || "Use the weather tool for Tehran",
      tools: ["weather"],
      maxSteps: 5
    });

    await ctx.reply(result.text);
  });

  return bot;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createBot().start();
}

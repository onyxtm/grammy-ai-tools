import { z } from "zod";
import { Bot } from "grammy";
import {
  createGrammyAi,
  createToolRegistry,
  defineTool,
  grammyAiMiddleware
} from "@onyxtm/grammy-ai";
import { createProviderRouter, openaiPreset } from "@onyxtm/grammy-ai-providers";

export function buildScenario() {
  return {
    name: "03-tool-calling",
    description: "Registers typed local tools and enables AI tool execution"
  };
}

export function createBot() {
  const bot = new Bot(process.env.BOT_TOKEN ?? "");

  const plugin = createGrammyAi({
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

  bot.use(grammyAiMiddleware(plugin) as never);

  bot.command("tool", async (ctx) => {
    const result = await (ctx as any).ai.chat({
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
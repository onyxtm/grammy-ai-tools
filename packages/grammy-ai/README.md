# @onyxtm/grammy-ai

Production-grade AI plugin and middleware toolkit for grammY bots.

## Features

- Declarative AI plugin builder for grammY
- AI SDK v6 text + streaming support
- Tool registry (typed local tools + MCP-backed tools)
- Memory adapters (in-memory, Redis, Postgres)
- RAG integration contracts and adapters
- Safety, rate limits, idempotency, and observability hooks

## Quick Start

```ts
import { Bot } from "grammy";
import { createGrammyAi, grammyAiMiddleware } from "@onyxtm/grammy-ai";
import { createProviderRouter, openaiPreset } from "@onyxtm/grammy-ai-providers";

const bot = new Bot(process.env.BOT_TOKEN ?? "");

const ai = createGrammyAi({
  providerRouter: createProviderRouter({
    primary: openaiPreset({ model: "gpt-4o-mini" })
  })
});

bot.use(grammyAiMiddleware(ai) as never);

bot.command("ai", async (ctx) => {
  const result = await (ctx as any).ai.chat({ prompt: ctx.match.trim() || "Say hi" });
  await ctx.reply(result.text);
});

bot.start();
```

## API Exports

- `createGrammyAi`
- `grammyAiMiddleware`
- `defineTool`
- `createToolRegistry`
- `createMemoryAdapter`
- `createTelegramStreamer`
- `extractMultimodalInput`
- `sessionResolverFromChat`
- `sessionResolverFromConversation`
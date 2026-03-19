import { createServer, request } from "node:http";
import { afterEach, describe, expect, test, vi } from "vitest";
import { webhookCallback } from "grammy";

vi.mock("@onyxtm/grammy-ai", () => ({
  createGrammyAi: () => ({
    getToolRegistry: () => ({
      registerMany: () => undefined
    })
  }),
  grammyAiMiddleware:
    () =>
    async (ctx: { ai?: unknown }, next: () => Promise<void>) => {
      ctx.ai = {
        chat: async ({ prompt }: { prompt: string }) => ({ text: `mock:${prompt}` }),
        streamChat: async ({
          prompt,
          onToken
        }: {
          prompt: string;
          onToken?: (token: string) => void | Promise<void>;
        }) => {
          if (onToken) {
            await onToken("mock-token");
          }
          return { text: `mock-stream:${prompt}` };
        },
        clearMemory: async () => undefined,
        health: async () => ({ ok: true })
      };
      await next();
    },
  createToolRegistry: () => ({
    register: () => undefined,
    registerMany: () => undefined,
    list: () => []
  }),
  defineTool: <T>(spec: T) => spec,
  createTelegramStreamer: async (ctx: { reply: (text: string) => Promise<unknown> }) => ({
    push: async (_token: string) => undefined,
    finalize: async (text: string) => {
      await ctx.reply(text);
    }
  })
}));

vi.mock("@onyxtm/grammy-ai-storage-redis", () => ({
  createRedisMemoryAdapter: () => ({})
}));

type TelegramApiCall = {
  method: string;
  payload: Record<string, unknown>;
};

afterEach(() => {
  vi.clearAllMocks();
});

function buildCommandUpdate(text: string, commandToken: string): Record<string, unknown> {
  return {
    update_id: 1,
    message: {
      message_id: 10,
      date: 1_700_000_000,
      chat: {
        id: 42,
        type: "private"
      },
      from: {
        id: 7,
        is_bot: false,
        first_name: "Tester"
      },
      text,
      entities: [
        {
          type: "bot_command",
          offset: 0,
          length: commandToken.length
        }
      ]
    }
  };
}

async function postUpdate(port: number, update: Record<string, unknown>): Promise<number> {
  return await new Promise<number>((resolve, reject) => {
    const req = request(
      {
        hostname: "127.0.0.1",
        port,
        method: "POST",
        path: "/webhook",
        headers: {
          "content-type": "application/json"
        }
      },
      (res) => {
        res.on("data", () => undefined);
        res.on("end", () => {
          resolve(res.statusCode ?? 0);
        });
      }
    );

    req.on("error", reject);
    req.write(JSON.stringify(update));
    req.end();
  });
}

describe("webhook e2e", () => {
  test("handles command via webhook callback and sends telegram response", async () => {
    process.env.BOT_TOKEN = "123456:TEST_TOKEN";

    const module = await import("../src/main");
    const maybeBot = module.createBot();
    const bot = maybeBot instanceof Promise ? await maybeBot : maybeBot;
    bot.botInfo = {
      id: 999,
      is_bot: true,
      first_name: "onyx",
      username: "onyx_test_bot",
      can_join_groups: true,
      can_read_all_group_messages: false,
      supports_inline_queries: false
    } as never;

    const telegramCalls: TelegramApiCall[] = [];
    bot.api.config.use(async (_prev: unknown, method: string, payload: Record<string, unknown> | undefined) => {
      telegramCalls.push({
        method,
        payload: (payload ?? {}) as Record<string, unknown>
      });

      if (method === "getMe") {
        return { ok: true, result: bot.botInfo } as never;
      }

      if (method === "sendMessage" || method === "editMessageText") {
        return {
          ok: true,
          result: {
            message_id: 100,
          date: 1_700_000_001,
          chat: {
            id: 42,
            type: "private"
          },
          text: String((payload as { text?: string }).text ?? "")
          }
        } as never;
      }

      return { ok: true, result: true } as never;
    });

    const callback = webhookCallback(bot, "http");
    const server = createServer((req, res) => {
      void callback(req, res);
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });

    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Failed to bind webhook test server");
    }

    const update = buildCommandUpdate("/forget", "/forget");
    const status = await postUpdate(address.port, update);

    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });

    expect(status).toBe(200);

    const replyCall = telegramCalls.find((call) => call.method === "sendMessage");
    expect(replyCall).toBeDefined();
    const replyText = String(replyCall?.payload.text ?? "");

    expect(replyText).toBe("Memory cleared for this chat.");
  }, 15000);
});

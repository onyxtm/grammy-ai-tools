import { beforeEach, describe, expect, test, vi } from "vitest";
import { createProviderRouter } from "@onyxtm/grammy-ai-providers";
import { createRuntimeEngine } from "../src/runtime";

const { generateTextMock, streamTextMock } = vi.hoisted(() => ({
  generateTextMock: vi.fn(async (_options?: unknown) => ({
    text: "hello from ai",
    usage: { inputTokens: 4, outputTokens: 5, totalTokens: 9 }
  })),
  streamTextMock: vi.fn((_options?: unknown) => ({
    textStream: (async function* () {
      yield "hel";
      yield "lo";
    })(),
    usage: { totalTokens: 5, inputTokens: 2, outputTokens: 3 }
  }))
}));

vi.mock("ai", () => ({
  generateText: generateTextMock,
  streamText: streamTextMock,
  tool: (definition: unknown) => definition
}));

describe("runtime engine", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    generateTextMock.mockResolvedValue({
      text: "hello from ai",
      usage: { inputTokens: 4, outputTokens: 5, totalTokens: 9 }
    });
    streamTextMock.mockReturnValue({
      textStream: (async function* () {
        yield "hel";
        yield "lo";
      })(),
      usage: { totalTokens: 5, inputTokens: 2, outputTokens: 3 }
    });
  });

  test("handles chat and writes memory", async () => {
    const providerRouter = createProviderRouter({
      primary: {
        name: "mock",
        model: () => ({})
      }
    });

    const runtime = createRuntimeEngine(
      {
        chat: { id: 123 },
        from: { id: 10 }
      } as never,
      {
        providerRouter
      }
    );

    const response = await runtime.chat({ prompt: "hi" });
    expect(response.text).toBe("hello from ai");

    const memory = await runtime.getMemory();
    expect(memory.messages).toHaveLength(2);
    expect(memory.messages[0]?.role).toBe("user");
    expect(memory.messages[1]?.role).toBe("assistant");
  });

  test("streams chat", async () => {
    const providerRouter = createProviderRouter({
      primary: {
        name: "mock",
        model: () => ({})
      }
    });

    const runtime = createRuntimeEngine(
      {
        chat: { id: 123 },
        from: { id: 10 }
      } as never,
      {
        providerRouter
      }
    );

    const streamed: string[] = [];
    const result = await runtime.streamChat({
      prompt: "hi",
      onToken: async (chunk) => {
        streamed.push(chunk);
      }
    });

    expect(result.text).toBe("hello");
    expect(streamed.join("")).toBe("hello");
  });

  test("respects idempotency key to avoid duplicated generation", async () => {
    const providerRouter = createProviderRouter({
      primary: {
        name: "mock",
        model: () => ({})
      }
    });

    const runtime = createRuntimeEngine(
      {
        chat: { id: 777 },
        from: { id: 44 }
      } as never,
      {
        providerRouter
      }
    );

    const first = await runtime.chat({
      prompt: "hello",
      idempotencyKey: "k1"
    });
    const second = await runtime.chat({
      prompt: "hello again",
      idempotencyKey: "k1"
    });

    expect(first.text).toBe("hello from ai");
    expect(second.text).toBe("hello from ai");
    expect(generateTextMock).toHaveBeenCalledTimes(1);
  });

  test("truncates output according to safety maxOutputLength", async () => {
    generateTextMock.mockResolvedValueOnce({
      text: "1234567890",
      usage: { inputTokens: 1, outputTokens: 9, totalTokens: 10 }
    });

    const providerRouter = createProviderRouter({
      primary: {
        name: "mock",
        model: () => ({})
      }
    });

    const runtime = createRuntimeEngine(
      {
        chat: { id: 1 }
      } as never,
      {
        providerRouter,
        safety: {
          maxOutputLength: 5
        }
      }
    );

    const response = await runtime.chat({ prompt: "truncate this" });
    expect(response.text).toBe("12345");
  });

  test("reports provider and rag health checks", async () => {
    const rag = {
      retrieve: vi.fn(async () => ({ items: [], asText: "" })),
      healthCheck: vi.fn(async () => ({ ok: true, details: "rag-ok" }))
    };

    const providerRouter = createProviderRouter({
      primary: {
        name: "primary",
        model: () => ({})
      }
    });

    const runtime = createRuntimeEngine(
      {
        chat: { id: 42 }
      } as never,
      {
        providerRouter,
        rag: rag as never
      }
    );

    const health = await runtime.health();
    expect(health.memory.ok).toBe(true);
    expect(health.rag?.ok).toBe(true);
    expect(health.providers.details).toContain("primary");
  });

  test("injects rag context into prompt when retriever returns items", async () => {
    const rag = {
      retrieve: vi.fn(async () => ({
        items: [{ id: "r1", content: "ctx", score: 1 }],
        asText: "[1] context line"
      })),
      healthCheck: vi.fn(async () => ({ ok: true }))
    };

    const providerRouter = createProviderRouter({
      primary: {
        name: "mock",
        model: () => ({})
      }
    });

    const runtime = createRuntimeEngine(
      {
        chat: { id: 9 }
      } as never,
      {
        providerRouter,
        rag: rag as never
      }
    );

    await runtime.chat({ prompt: "question", ragQuery: "query" });

    const call = generateTextMock.mock.calls.at(0)?.[0] as
      | {
          messages?: Array<{ content?: string }>;
        }
      | undefined;
    const lastMessage = call?.messages?.at(-1);

    expect(lastMessage?.content).toContain("Retrieved context");
    expect(lastMessage?.content).toContain("[1] context line");
  });

  test("clears memory for current session", async () => {
    const providerRouter = createProviderRouter({
      primary: {
        name: "mock",
        model: () => ({})
      }
    });

    const runtime = createRuntimeEngine(
      {
        chat: { id: 999 },
        from: { id: 7 }
      } as never,
      {
        providerRouter
      }
    );

    await runtime.chat({ prompt: "save" });
    expect((await runtime.getMemory()).messages.length).toBeGreaterThan(0);

    await runtime.clearMemory();
    expect((await runtime.getMemory()).messages).toHaveLength(0);
  });

  test("enforces runtime limits from config", async () => {
    const providerRouter = createProviderRouter({
      primary: {
        name: "mock",
        model: () => ({})
      }
    });

    const runtime = createRuntimeEngine(
      {
        chat: { id: 123 }
      } as never,
      {
        providerRouter,
        limits: {
          requestsPerMinute: 1
        }
      }
    );

    await runtime.chat({ prompt: "first" });
    await expect(runtime.chat({ prompt: "second" })).rejects.toThrow(/rate limit exceeded/i);
  });

  test("respects concurrency lock in runtime", async () => {
    generateTextMock.mockImplementationOnce(
      async () =>
        await new Promise((resolve) => {
          setTimeout(
            () =>
              resolve({
                text: "delayed",
                usage: { inputTokens: 0, outputTokens: 1, totalTokens: 1 }
              }),
            40
          );
        })
    );

    const providerRouter = createProviderRouter({
      primary: {
        name: "mock",
        model: () => ({})
      }
    });

    const runtime = createRuntimeEngine(
      {
        chat: { id: 321 }
      } as never,
      {
        providerRouter,
        limits: {
          maxConcurrentPerSession: 1
        }
      }
    );

    const first = runtime.chat({ prompt: "first" });
    const second = runtime.chat({ prompt: "second" });

    await expect(second).rejects.toThrow(/too many concurrent/i);
    await expect(first).resolves.toMatchObject({ text: "delayed" });
  });
});

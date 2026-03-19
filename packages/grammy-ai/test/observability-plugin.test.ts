import { describe, expect, test, vi } from "vitest";
import { createProviderRouter } from "@onyxtm/grammy-ai-providers";
import { createObservability } from "../src/observability";
import {
  createGrammyAi,
  grammyAiMiddleware,
  runnerSafeMiddleware,
  sessionResolverFromChat,
  sessionResolverFromConversation
} from "../src/plugin";
import { defineTool } from "../src/tools";
import type { AiRuntime } from "../src/types";

interface TestContext {
  chat?: { id: number };
  from?: { id: number };
  ai?: AiRuntime;
}

describe("observability", () => {
  test("supports event subscriptions and unsubscription", () => {
    const obs = createObservability();
    const received: string[] = [];

    const unsubscribe = obs.events.subscribe((event) => {
      received.push(event.type);
    });

    obs.emit({ type: "prompt", requestId: "r1", sessionId: "s1", prompt: "hi" });
    unsubscribe();
    obs.emit({ type: "error", requestId: "r1", sessionId: "s1", error: "ignored" });

    expect(received).toEqual(["prompt"]);
  });

  test("logs through custom logger and applies redaction", () => {
    const logger = vi.fn();
    const obs = createObservability({
      logger,
      redact: (event) => ({
        ...event,
        message: "[redacted]"
      })
    });

    obs.log({
      level: "info",
      message: "secret",
      requestId: "r1",
      sessionId: "s1"
    });

    expect(logger).toHaveBeenCalledWith(
      expect.objectContaining({
        level: "info",
        message: "[redacted]",
        requestId: "r1",
        sessionId: "s1"
      })
    );
  });

  test("falls back to console log functions", () => {
    const spyLog = vi.spyOn(console, "log").mockImplementation(() => {});
    const spyWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const spyError = vi.spyOn(console, "error").mockImplementation(() => {});

    const obs = createObservability();
    obs.log({ level: "info", message: "info" });
    obs.log({ level: "warn", message: "warn" });
    obs.log({ level: "error", message: "err" });

    expect(spyLog).toHaveBeenCalled();
    expect(spyWarn).toHaveBeenCalled();
    expect(spyError).toHaveBeenCalled();
  });

  test("wraps work in spans and propagates success/error", async () => {
    const obs = createObservability();
    await expect(
      obs.withSpan("ok-span", { attempt: 1 }, async () => "value")
    ).resolves.toBe("value");

    const spyError = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(
      obs.withSpan("bad-span", { attempt: 1 }, async () => {
        throw new Error("span failure");
      })
    ).rejects.toThrow("span failure");
    expect(spyError).toHaveBeenCalled();
  });
});

describe("plugin helpers", () => {
  test("creates middleware and attaches ctx.ai", async () => {
    const plugin = createGrammyAi({
      providerRouter: createProviderRouter({
        primary: { name: "mock", model: () => ({}) }
      })
    });

    const ctx: TestContext = {
      chat: { id: 1 },
      from: { id: 2 }
    };

    let nextCalled = false;
    await grammyAiMiddleware(plugin)(ctx as never, async () => {
      nextCalled = true;
    });

    expect(ctx.ai).toBeDefined();
    if (!ctx.ai) {
      throw new Error("Expected ai runtime to be attached");
    }
    expect(typeof ctx.ai.chat).toBe("function");
    expect(nextCalled).toBe(true);
  });

  test("supports tool registration API", async () => {
    const plugin = createGrammyAi({
      providerRouter: createProviderRouter({
        primary: { name: "mock", model: () => ({}) }
      })
    });

    plugin.registerTool(
      defineTool({
        name: "echo",
        description: "echo",
        inputSchema: { parse: (v: unknown) => v } as never,
        execute: async (value) => value
      })
    );

    expect(plugin.getToolRegistry().has("echo")).toBe(true);
  });

  test("runnerSafeMiddleware invokes both plugin middleware and next", async () => {
    const plugin = createGrammyAi({
      providerRouter: createProviderRouter({
        primary: { name: "mock", model: () => ({}) }
      })
    });

    const ctx: TestContext = {
      chat: { id: 1 },
      from: { id: 2 }
    };

    let nextCalled = false;
    await runnerSafeMiddleware(plugin)(ctx as never, async () => {
      nextCalled = true;
    });

    expect(ctx.ai).toBeDefined();
    expect(nextCalled).toBe(true);
  });

  test("session resolvers derive ids from chat/from contexts", () => {
    expect(
      sessionResolverFromChat({
        chat: { id: 123 }
      } as never)
    ).toBe("123");

    expect(
      sessionResolverFromChat({
        from: { id: 456 }
      } as never)
    ).toBe("user:456");

    expect(sessionResolverFromChat({} as never)).toBe("global");

    const resolveConversation = sessionResolverFromConversation("conv");
    expect(
      resolveConversation({
        chat: { id: 1 },
        from: { id: 2 }
      } as never)
    ).toBe("conv:1:2");
  });
});

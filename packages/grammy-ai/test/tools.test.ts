import { z } from "zod";
import { describe, expect, test } from "vitest";
import { createToolRegistry, defineTool } from "../src/tools";

describe("tool registry", () => {
  test("registers and executes typed tools", async () => {
    const registry = createToolRegistry();

    registry.register(
      defineTool({
        name: "sum",
        description: "sum two numbers",
        inputSchema: z.object({ a: z.number(), b: z.number() }),
        execute: async ({ a, b }) => a + b
      })
    );

    const output = await registry.execute(
      "sum",
      { a: 2, b: 3 },
      {
        ctx: { chat: { id: 1 } } as never,
        sessionId: "s1",
        requestId: "r1"
      }
    );

    expect(output).toBe(5);
  });

  test("filters tool list by names and chat policy", () => {
    const registry = createToolRegistry([
      defineTool({
        name: "public",
        description: "public tool",
        inputSchema: z.object({}),
        execute: async () => "ok"
      }),
      defineTool({
        name: "private",
        description: "private",
        inputSchema: z.object({}),
        policy: { allowChats: [10] },
        execute: async () => "ok"
      }),
      defineTool({
        name: "denied",
        description: "denied",
        inputSchema: z.object({}),
        policy: { denyChats: [10] },
        execute: async () => "ok"
      })
    ]);

    expect(registry.list({ chatId: 10 }).map((tool) => tool.name)).toEqual([
      "public",
      "private"
    ]);
    expect(registry.list({ names: ["private"] }).map((tool) => tool.name)).toEqual(["private"]);
  });

  test("throws for unknown tools", async () => {
    const registry = createToolRegistry();
    await expect(
      registry.execute(
        "missing",
        {},
        {
          ctx: { chat: { id: 1 } } as never,
          sessionId: "s1",
          requestId: "r1"
        }
      )
    ).rejects.toThrow(/unknown tool/i);
  });

  test("blocks tool execution by deny policy", async () => {
    const registry = createToolRegistry([
      defineTool({
        name: "admin",
        description: "admin only",
        inputSchema: z.object({}),
        policy: { denyChats: [1] },
        execute: async () => "should-not-run"
      })
    ]);

    await expect(
      registry.execute(
        "admin",
        {},
        {
          ctx: { chat: { id: 1 } } as never,
          sessionId: "s1",
          requestId: "r1"
        }
      )
    ).rejects.toThrow(/blocked by policy/i);
  });

  test("enforces per-tool timeout", async () => {
    const registry = createToolRegistry([
      defineTool({
        name: "slow",
        description: "slow tool",
        inputSchema: z.object({}),
        policy: { timeoutMs: 10 },
        execute: async () => await new Promise((resolve) => setTimeout(resolve, 50))
      })
    ]);

    await expect(
      registry.execute(
        "slow",
        {},
        {
          ctx: { chat: { id: 7 } } as never,
          sessionId: "s1",
          requestId: "r1"
        }
      )
    ).rejects.toThrow(/timed out/i);
  });
});

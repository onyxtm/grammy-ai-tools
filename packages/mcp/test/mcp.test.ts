import { beforeEach, describe, expect, test, vi } from "vitest";
import { McpClient, createMcpBackedTools } from "../src/index";

describe("McpClient", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  test("lists tools", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: "1",
          result: {
            tools: [{ name: "weather", description: "Get weather" }]
          }
        }),
        { status: 200 }
      )
    );

    const client = new McpClient({ endpoint: "https://example.com/mcp" });
    const tools = await client.listTools();

    expect(tools).toHaveLength(1);
    expect(tools[0]?.name).toBe("weather");
  });

  test("applies schema defaults and request headers", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: "1",
          result: {
            tools: [{ name: "no-description" }]
          }
        }),
        { status: 200 }
      )
    );

    const client = new McpClient({
      endpoint: "https://example.com/mcp",
      headers: {
        authorization: "Bearer token"
      }
    });

    const tools = await client.listTools();
    expect(tools[0]?.description).toBe("");

    expect(fetchSpy).toHaveBeenCalledWith(
      "https://example.com/mcp",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          "content-type": "application/json",
          authorization: "Bearer token"
        })
      })
    );
  });

  test("calls a tool and returns structured result", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: "1",
          result: {
            content: { ok: true },
            isError: false
          }
        }),
        { status: 200 }
      )
    );

    const client = new McpClient({ endpoint: "https://example.com/mcp" });
    const result = await client.callTool("weather", { city: "Tehran" });

    expect(result).toEqual({
      content: { ok: true },
      isError: false
    });
  });

  test("throws on non-2xx MCP response", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("bad", { status: 500 })
    );

    const client = new McpClient({ endpoint: "https://example.com/mcp" });
    await expect(client.listTools()).rejects.toThrow(/request failed/i);
  });

  test("throws when MCP returns json-rpc error", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: "1",
          error: {
            message: "rpc failure"
          }
        }),
        { status: 200 }
      )
    );

    const client = new McpClient({ endpoint: "https://example.com/mcp" });
    await expect(client.listTools()).rejects.toThrow("rpc failure");
  });

  test("throws for invalid tool schema payloads", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: "1",
          result: {
            tools: [{ description: "missing name field" }]
          }
        }),
        { status: 200 }
      )
    );

    const client = new McpClient({ endpoint: "https://example.com/mcp" });
    await expect(client.listTools()).rejects.toThrow();
  });

  test("creates MCP-backed tool wrappers", async () => {
    const listTools = vi.fn(async () => [
      { name: "weather", description: "Weather", inputSchema: {} }
    ]);
    const callTool = vi.fn(async () => ({ content: "sunny", isError: false }));

    const tools = await createMcpBackedTools({
      listTools,
      callTool
    } as unknown as McpClient);

    expect(tools).toHaveLength(1);
    const first = tools[0];
    expect(first).toBeDefined();
    const output = await first!.execute({ city: "Tehran" });
    expect(output).toBe("sunny");
    expect(callTool).toHaveBeenCalledWith("weather", { city: "Tehran" });
  });

  test("throws when MCP-backed tool returns error result", async () => {
    const tools = await createMcpBackedTools({
      listTools: async () => [{ name: "danger", description: "Danger", inputSchema: {} }],
      callTool: async () => ({ content: "nope", isError: true })
    } as unknown as McpClient);

    const first = tools[0];
    expect(first).toBeDefined();
    await expect(first!.execute({})).rejects.toThrow(/returned an error/i);
  });
});

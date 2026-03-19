import { createMcpBackedTools, type McpClient } from "@onyxtm/grammy-ai-mcp";
import type { Context } from "grammy";
import type { z } from "zod";
import type { ToolDefinition, ToolExecutionContext } from "./types";

export type AnyToolDefinition = ToolDefinition<z.ZodTypeAny, unknown>;

export function defineTool<TInput extends z.ZodTypeAny, TOutput>(
  spec: ToolDefinition<TInput, TOutput>
): ToolDefinition<TInput, TOutput> {
  return spec;
}

export class ToolRegistry {
  private readonly tools = new Map<string, AnyToolDefinition>();

  register<TInput extends z.ZodTypeAny, TOutput>(
    tool: ToolDefinition<TInput, TOutput>
  ): ToolDefinition<TInput, TOutput> {
    this.tools.set(tool.name, tool as AnyToolDefinition);
    return tool;
  }

  registerMany(tools: AnyToolDefinition[]): void {
    for (const tool of tools) {
      this.tools.set(tool.name, tool);
    }
  }

  async registerMcp(client: McpClient): Promise<void> {
    const mcpTools = await createMcpBackedTools(client);

    for (const mcpTool of mcpTools) {
      this.tools.set(mcpTool.name, {
        name: mcpTool.name,
        description: mcpTool.description,
        inputSchema: undefined as never,
        execute: async (input) => mcpTool.execute((input ?? {}) as Record<string, unknown>)
      });
    }
  }

  list(context?: { chatId?: number; names?: string[] }): AnyToolDefinition[] {
    let values = [...this.tools.values()];

    if (context?.names && context.names.length > 0) {
      const selected = new Set(context.names);
      values = values.filter((tool) => selected.has(tool.name));
    }

    const chatId = context?.chatId;
    if (chatId !== undefined) {
      values = values.filter((tool) => this.allowedByPolicy(tool, chatId));
    }

    return values;
  }

  async execute(
    name: string,
    input: unknown,
    context: ToolExecutionContext<Context>
  ): Promise<unknown> {
    const tool = this.tools.get(name);
    if (!tool) {
      throw new Error(`Unknown tool: ${name}`);
    }

    const chatId = context.ctx.chat?.id;
    if (chatId !== undefined && !this.allowedByPolicy(tool, chatId)) {
      throw new Error(`Tool ${name} is blocked by policy for chat ${chatId}`);
    }

    const parsed = tool.inputSchema?.parse ? tool.inputSchema.parse(input) : input;

    return runWithTimeout(
      () => tool.execute(parsed as never, context),
      tool.policy?.timeoutMs
    );
  }

  has(name: string): boolean {
    return this.tools.has(name);
  }

  private allowedByPolicy(tool: AnyToolDefinition, chatId: number): boolean {
    if (tool.policy?.allowChats && !tool.policy.allowChats.includes(chatId)) {
      return false;
    }

    if (tool.policy?.denyChats?.includes(chatId)) {
      return false;
    }

    return true;
  }
}

async function runWithTimeout<T>(fn: () => Promise<T>, timeoutMs?: number): Promise<T> {
  if (!timeoutMs) {
    return fn();
  }

  const timeout = new Promise<never>((resolve, reject) => {
    void resolve;
    const timer = setTimeout(() => {
      clearTimeout(timer);
      reject(new Error(`Tool execution timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  return Promise.race([fn(), timeout]);
}

export function createToolRegistry(initialTools: AnyToolDefinition[] = []): ToolRegistry {
  const registry = new ToolRegistry();
  registry.registerMany(initialTools);
  return registry;
}

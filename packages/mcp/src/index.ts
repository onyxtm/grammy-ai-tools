import { z } from "zod";

export const mcpToolSchema = z.object({
  name: z.string(),
  description: z.string().default(""),
  inputSchema: z.record(z.string(), z.unknown()).optional()
});

export type McpToolDefinition = z.infer<typeof mcpToolSchema>;

export interface McpClientConfig {
  endpoint: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export interface McpCallResult {
  content: unknown;
  isError?: boolean;
}

export class McpClient {
  constructor(private readonly config: McpClientConfig) {}

  async listTools(): Promise<McpToolDefinition[]> {
    const response = await this.sendRequest("tools/list", {});
    const tools = z.array(mcpToolSchema).parse((response as { tools?: unknown }).tools ?? []);
    return tools;
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<McpCallResult> {
    const response = await this.sendRequest("tools/call", {
      name,
      arguments: args
    });

    return {
      content: (response as { content?: unknown }).content,
      isError: (response as { isError?: boolean }).isError
    };
  }

  private async sendRequest(method: string, params: Record<string, unknown>): Promise<unknown> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.config.timeoutMs ?? 15_000);

    try {
      const payload = {
        jsonrpc: "2.0",
        id: crypto.randomUUID(),
        method,
        params
      };

      const response = await fetch(this.config.endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(this.config.headers ?? {})
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      if (!response.ok) {
        throw new Error(`MCP request failed (${response.status})`);
      }

      const body = (await response.json()) as {
        result?: unknown;
        error?: { message?: string };
      };

      if (body.error) {
        throw new Error(body.error.message ?? "MCP error");
      }

      return body.result;
    } finally {
      clearTimeout(timeout);
    }
  }
}

export interface McpBackedTool {
  name: string;
  description: string;
  execute: (input: Record<string, unknown>) => Promise<unknown>;
}

export async function createMcpBackedTools(client: McpClient): Promise<McpBackedTool[]> {
  const tools = await client.listTools();
  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    execute: async (input) => {
      const result = await client.callTool(tool.name, input);
      if (result.isError) {
        throw new Error(`MCP tool ${tool.name} returned an error`);
      }
      return result.content;
    }
  }));
}
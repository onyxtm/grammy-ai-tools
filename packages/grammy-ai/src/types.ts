import type { ProviderRouter } from "@onyxtm/grammy-ai-providers";
import type { RagPipeline } from "@onyxtm/grammy-ai-rag";
import type { Context, MiddlewareFn } from "grammy";
import type { z } from "zod";

export type MemoryRole = "system" | "user" | "assistant" | "tool";

export interface MemoryMessage {
  role: MemoryRole;
  content: string;
  name?: string;
  timestamp: number;
  metadata?: Record<string, unknown>;
}

export interface MemorySession {
  sessionId: string;
  messages: MemoryMessage[];
}

export interface MemoryAdapter {
  getSession(sessionId: string): Promise<MemorySession>;
  setSession(session: MemorySession): Promise<void>;
  appendMessage(sessionId: string, message: MemoryMessage): Promise<void>;
  clearSession(sessionId: string): Promise<void>;
  healthCheck(): Promise<{ ok: boolean; details?: string }>;
}

export interface ToolExecutionContext<C extends Context = Context> {
  ctx: C;
  sessionId: string;
  requestId: string;
}

export interface ToolPolicy {
  allowChats?: number[];
  denyChats?: number[];
  timeoutMs?: number;
}

export interface ToolDefinition<TInput extends z.ZodTypeAny, TOutput> {
  name: string;
  description: string;
  inputSchema: TInput;
  execute: (input: z.infer<TInput>, context: ToolExecutionContext) => Promise<TOutput>;
  policy?: ToolPolicy;
}

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
}

export interface SafetyConfig {
  enabled?: boolean;
  maxInputLength?: number;
  maxOutputLength?: number;
  blockedPatterns?: RegExp[];
  allowPatterns?: RegExp[];
  moderation?: (input: {
    text: string;
    sessionId: string;
    direction: "input" | "output";
  }) => Promise<ModerationResult>;
}

export interface LimitConfig {
  requestsPerMinute?: number;
  maxConcurrentPerSession?: number;
}

export interface RetentionConfig {
  maxMessages?: number;
}

export interface MultimodalHandlers<C extends Context = Context> {
  transcribeVoice?: (fileId: string, ctx: C) => Promise<string>;
  describeImage?: (fileId: string, ctx: C) => Promise<string>;
}

export interface LoggerEvent {
  level: "debug" | "info" | "warn" | "error";
  message: string;
  requestId?: string;
  sessionId?: string;
  error?: unknown;
  metadata?: Record<string, unknown>;
}

export interface EventPayload {
  type: "prompt" | "tool" | "latency" | "token" | "error" | "fallback";
  requestId: string;
  sessionId: string;
  provider?: string;
  toolName?: string;
  elapsedMs?: number;
  prompt?: string;
  tokens?: number;
  error?: string;
  metadata?: Record<string, unknown>;
}

export interface ObservabilityConfig {
  serviceName?: string;
  logger?: (event: LoggerEvent) => void;
  redact?: (record: Record<string, unknown>) => Record<string, unknown>;
}

export interface ChatRequest {
  prompt: string;
  systemPrompt?: string;
  ragQuery?: string;
  idempotencyKey?: string;
  tools?: string[];
  maxSteps?: number;
}

export interface ChatResponse {
  text: string;
  provider: string;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
  toolCalls?: Array<{
    name: string;
    args: unknown;
    result: unknown;
  }>;
}

export interface StreamChatRequest extends ChatRequest {
  onToken?: (token: string) => Promise<void> | void;
}

export interface StreamChatResponse {
  provider: string;
  text: string;
  usage?: ChatResponse["usage"];
}

export interface AiHealthReport {
  memory: { ok: boolean; details?: string };
  rag?: { ok: boolean; details?: string };
  providers: { ok: boolean; details?: string };
}

export interface AiRuntime {
  chat(request: ChatRequest): Promise<ChatResponse>;
  streamChat(request: StreamChatRequest): Promise<StreamChatResponse>;
  clearMemory(): Promise<void>;
  getMemory(): Promise<MemorySession>;
  health(): Promise<AiHealthReport>;
}

export type AiFlavor<C extends Context> = C & {
  ai: AiRuntime;
};

export interface GrammyAiPluginConfig<C extends Context = Context> {
  providerRouter: ProviderRouter;
  memory?: MemoryAdapter;
  rag?: RagPipeline;
  safety?: SafetyConfig;
  limits?: LimitConfig;
  retention?: RetentionConfig;
  observability?: ObservabilityConfig;
  multimodal?: MultimodalHandlers<C>;
  sessionResolver?: (ctx: C) => string;
}

export interface GrammyAiPlugin<C extends Context = Context> {
  config: GrammyAiPluginConfig<C>;
  middleware(): MiddlewareFn<AiFlavor<C>>;
  runtime(ctx: C): AiRuntime;
}

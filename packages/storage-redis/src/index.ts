import type { MemoryAdapter, MemoryMessage, MemorySession } from "@onyxtm/grammy-ai";
import Redis from "ioredis";

export interface RedisLike {
  lrange(key: string, start: number, stop: number): Promise<string[]>;
  rpush(key: string, ...elements: string[]): Promise<number>;
  expire(key: string, seconds: number): Promise<number>;
  del(key: string): Promise<number>;
  ping(): Promise<string>;
}

export interface RedisMemoryAdapterConfig {
  redis?: RedisLike;
  url?: string;
  prefix?: string;
  ttlSeconds?: number;
}

export class RedisMemoryAdapter implements MemoryAdapter {
  private readonly redis: RedisLike;
  private readonly prefix: string;
  private readonly ttlSeconds?: number;

  constructor(config: RedisMemoryAdapterConfig = {}) {
    this.redis = config.redis ?? new Redis(config.url ?? process.env.REDIS_URL ?? "redis://localhost:6379");
    this.prefix = config.prefix ?? "grammy-ai";
    this.ttlSeconds = config.ttlSeconds;
  }

  async getSession(sessionId: string): Promise<MemorySession> {
    const key = this.sessionKey(sessionId);
    const raw = await this.redis.lrange(key, 0, -1);

    return {
      sessionId,
      messages: raw.map(parseMessage)
    };
  }

  async setSession(session: MemorySession): Promise<void> {
    const key = this.sessionKey(session.sessionId);
    await this.redis.del(key);

    if (session.messages.length > 0) {
      await this.redis.rpush(
        key,
        ...session.messages.map((message) => JSON.stringify(message))
      );
    }

    if (this.ttlSeconds) {
      await this.redis.expire(key, this.ttlSeconds);
    }
  }

  async appendMessage(sessionId: string, message: MemoryMessage): Promise<void> {
    const key = this.sessionKey(sessionId);
    await this.redis.rpush(key, JSON.stringify(message));

    if (this.ttlSeconds) {
      await this.redis.expire(key, this.ttlSeconds);
    }
  }

  async clearSession(sessionId: string): Promise<void> {
    await this.redis.del(this.sessionKey(sessionId));
  }

  async healthCheck(): Promise<{ ok: boolean; details?: string }> {
    try {
      const pong = await this.redis.ping();
      return {
        ok: pong.toUpperCase() === "PONG",
        details: pong
      };
    } catch (error) {
      return {
        ok: false,
        details: error instanceof Error ? error.message : "Redis ping failed"
      };
    }
  }

  private sessionKey(sessionId: string): string {
    return `${this.prefix}:memory:${sessionId}`;
  }
}

export function createRedisMemoryAdapter(config: RedisMemoryAdapterConfig = {}): MemoryAdapter {
  return new RedisMemoryAdapter(config);
}

function parseMessage(raw: string): MemoryMessage {
  const parsed = JSON.parse(raw) as MemoryMessage;
  return {
    ...parsed,
    timestamp: parsed.timestamp ?? Date.now()
  };
}
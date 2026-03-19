import { describe, expect, test } from "vitest";
import { createRedisMemoryAdapter, type RedisLike } from "../src/index";

class FakeRedis implements RedisLike {
  private readonly data = new Map<string, string[]>();
  failPing = false;
  throwNonError = false;
  lastLrange: { key: string; start: number; stop: number } | undefined;
  expirations: Array<{ key: string; seconds: number }> = [];

  async lrange(key: string, start: number, stop: number): Promise<string[]> {
    this.lastLrange = { key, start, stop };
    return this.data.get(key) ?? [];
  }

  async rpush(key: string, ...elements: string[]): Promise<number> {
    const current = this.data.get(key) ?? [];
    current.push(...elements);
    this.data.set(key, current);
    return current.length;
  }

  async expire(_key: string, _seconds: number): Promise<number> {
    this.expirations.push({ key: _key, seconds: _seconds });
    return 1;
  }

  async del(key: string): Promise<number> {
    this.data.delete(key);
    return 1;
  }

  async ping(): Promise<string> {
    if (this.throwNonError) {
      throw "redis-non-error";
    }
    if (this.failPing) {
      throw new Error("redis-down");
    }
    return "PONG";
  }

  getList(key: string): string[] {
    return this.data.get(key) ?? [];
  }
}

describe("Redis memory adapter", () => {
  test("stores and retrieves session messages", async () => {
    const adapter = createRedisMemoryAdapter({ redis: new FakeRedis() });

    await adapter.appendMessage("chat-1", {
      role: "user",
      content: "hello",
      timestamp: 1
    });

    const session = await adapter.getSession("chat-1");
    expect(session.messages).toHaveLength(1);
    expect(session.messages[0]?.content).toBe("hello");
  });

  test("supports setSession/clearSession and TTL", async () => {
    const redis = new FakeRedis();
    const adapter = createRedisMemoryAdapter({
      redis,
      ttlSeconds: 120
    });

    await adapter.setSession({
      sessionId: "chat-2",
      messages: [
        {
          role: "user",
          content: "hello",
          timestamp: 1
        }
      ]
    });

    await adapter.appendMessage("chat-2", {
      role: "assistant",
      content: "reply",
      timestamp: 2
    });

    const session = await adapter.getSession("chat-2");
    expect(session.messages).toHaveLength(2);
    expect(redis.expirations.length).toBeGreaterThan(0);

    await adapter.clearSession("chat-2");
    const cleared = await adapter.getSession("chat-2");
    expect(cleared.messages).toHaveLength(0);
  });

  test("uses custom prefixes and handles empty setSession payloads", async () => {
    const redis = new FakeRedis();
    const adapter = createRedisMemoryAdapter({
      redis,
      prefix: "custom",
      ttlSeconds: 10
    });

    await adapter.setSession({
      sessionId: "chat-empty",
      messages: []
    });

    expect(redis.getList("custom:memory:chat-empty")).toEqual([]);
    expect(redis.expirations).toEqual([{ key: "custom:memory:chat-empty", seconds: 10 }]);

    await adapter.getSession("chat-empty");
    expect(redis.lastLrange).toEqual({
      key: "custom:memory:chat-empty",
      start: 0,
      stop: -1
    });
  });

  test("adds missing timestamp in parsed messages", async () => {
    const redis = new FakeRedis();
    await redis.rpush("grammy-ai:memory:chat-3", JSON.stringify({ role: "user", content: "x" }));

    const adapter = createRedisMemoryAdapter({ redis });
    const session = await adapter.getSession("chat-3");
    expect(session.messages[0]?.timestamp).toBeTypeOf("number");
  });

  test("reports failed health checks", async () => {
    const redis = new FakeRedis();
    redis.failPing = true;
    const adapter = createRedisMemoryAdapter({ redis });

    await expect(adapter.healthCheck()).resolves.toEqual({
      ok: false,
      details: "redis-down"
    });
  });

  test("reports healthy ping responses and default non-Error failures", async () => {
    const healthyRedis = new FakeRedis();
    const healthyAdapter = createRedisMemoryAdapter({ redis: healthyRedis });

    await expect(healthyAdapter.healthCheck()).resolves.toEqual({
      ok: true,
      details: "PONG"
    });

    const nonErrorRedis = new FakeRedis();
    nonErrorRedis.throwNonError = true;
    const unhealthyAdapter = createRedisMemoryAdapter({ redis: nonErrorRedis });

    await expect(unhealthyAdapter.healthCheck()).resolves.toEqual({
      ok: false,
      details: "Redis ping failed"
    });
  });
});

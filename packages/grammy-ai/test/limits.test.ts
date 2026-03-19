import { afterEach, describe, expect, test, vi } from "vitest";
import {
  InMemoryIdempotencyStore,
  SessionConcurrencyLimiter,
  SessionRateLimiter
} from "../src/limits";

describe("SessionRateLimiter", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  test("allows requests within limit window", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-19T00:00:00.000Z"));

    const limiter = new SessionRateLimiter({ requestsPerMinute: 2 });

    expect(() => limiter.assertWithinLimit("s1")).not.toThrow();
    expect(() => limiter.assertWithinLimit("s1")).not.toThrow();
  });

  test("blocks requests above limit and resets after one minute", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-19T00:00:00.000Z"));

    const limiter = new SessionRateLimiter({ requestsPerMinute: 1 });
    limiter.assertWithinLimit("s1");

    expect(() => limiter.assertWithinLimit("s1")).toThrow(/rate limit exceeded/i);

    vi.advanceTimersByTime(60_001);
    expect(() => limiter.assertWithinLimit("s1")).not.toThrow();
  });
});

describe("SessionConcurrencyLimiter", () => {
  test("blocks when concurrency limit is reached and releases after completion", async () => {
    const limiter = new SessionConcurrencyLimiter({ maxConcurrentPerSession: 1 });
    let release = () => {};

    const first = limiter.withSessionLock(
      "chat-1",
      async () =>
        await new Promise<string>((resolve) => {
          release = () => resolve("done");
        })
    );

    await expect(
      limiter.withSessionLock("chat-1", async () => "second")
    ).rejects.toThrow(/too many concurrent/i);

    release();
    await expect(first).resolves.toBe("done");

    await expect(
      limiter.withSessionLock("chat-1", async () => "after-release")
    ).resolves.toBe("after-release");
  });

  test("releases lock even when task throws", async () => {
    const limiter = new SessionConcurrencyLimiter({ maxConcurrentPerSession: 1 });

    await expect(
      limiter.withSessionLock("chat-1", async () => {
        throw new Error("boom");
      })
    ).rejects.toThrow("boom");

    await expect(
      limiter.withSessionLock("chat-1", async () => "recovered")
    ).resolves.toBe("recovered");
  });
});

describe("InMemoryIdempotencyStore", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test("stores and returns values for active TTL", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-19T00:00:00.000Z"));

    const store = new InMemoryIdempotencyStore(1_000);
    store.set("k1", { text: "ok", provider: "mock" });

    expect(store.get("k1")).toEqual({ text: "ok", provider: "mock" });
  });

  test("cleans up expired entries", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-19T00:00:00.000Z"));

    const store = new InMemoryIdempotencyStore(100);
    store.set("k1", { text: "expired", provider: "mock" });

    vi.advanceTimersByTime(101);
    expect(store.get("k1")).toBeUndefined();
  });
});

import type { ChatResponse, LimitConfig } from "./types";

export class SessionRateLimiter {
  private readonly requestsPerMinute: number;
  private readonly requests = new Map<string, number[]>();

  constructor(config: LimitConfig = {}) {
    this.requestsPerMinute = config.requestsPerMinute ?? 30;
  }

  assertWithinLimit(sessionId: string): void {
    const now = Date.now();
    const bucket = this.requests.get(sessionId) ?? [];
    const filtered = bucket.filter((timestamp) => now - timestamp <= 60_000);

    if (filtered.length >= this.requestsPerMinute) {
      throw new Error(`Rate limit exceeded (${this.requestsPerMinute} req/min)`);
    }

    filtered.push(now);
    this.requests.set(sessionId, filtered);
  }
}

export class SessionConcurrencyLimiter {
  private readonly maxConcurrentPerSession: number;
  private readonly inflight = new Map<string, number>();

  constructor(config: LimitConfig = {}) {
    this.maxConcurrentPerSession = config.maxConcurrentPerSession ?? 1;
  }

  async withSessionLock<T>(sessionId: string, fn: () => Promise<T>): Promise<T> {
    const current = this.inflight.get(sessionId) ?? 0;
    if (current >= this.maxConcurrentPerSession) {
      throw new Error(`Too many concurrent requests for session ${sessionId}`);
    }

    this.inflight.set(sessionId, current + 1);
    try {
      return await fn();
    } finally {
      const next = (this.inflight.get(sessionId) ?? 1) - 1;
      if (next <= 0) {
        this.inflight.delete(sessionId);
      } else {
        this.inflight.set(sessionId, next);
      }
    }
  }
}

export class InMemoryIdempotencyStore {
  private readonly entries = new Map<string, { value: ChatResponse; createdAt: number }>();

  constructor(private readonly ttlMs = 5 * 60_000) {}

  get(key: string): ChatResponse | undefined {
    this.cleanup();
    return this.entries.get(key)?.value;
  }

  set(key: string, value: ChatResponse): void {
    this.cleanup();
    this.entries.set(key, { value, createdAt: Date.now() });
  }

  private cleanup(): void {
    const now = Date.now();
    for (const [key, entry] of this.entries.entries()) {
      if (now - entry.createdAt > this.ttlMs) {
        this.entries.delete(key);
      }
    }
  }
}
import { describe, expect, test } from "vitest";
import { createPostgresMemoryAdapter, type PgPoolLike } from "../src/index";

class FakePool implements PgPoolLike {
  private readonly rows: Array<{ session_id: string; idx: number; role: string; content: string; name: string | null; timestamp: number; metadata: Record<string, unknown> | null }> = [];
  readonly queries: string[] = [];
  failHealth = false;

  async query<T = unknown>(text: string, values?: unknown[]): Promise<{ rows: T[] }> {
    this.queries.push(text);

    if (this.failHealth && text === "SELECT 1") {
      throw new Error("pg-down");
    }

    if (text.includes("SELECT COALESCE(MAX(idx)")) {
      const sessionId = values?.[0] as string;
      const max = this.rows.filter((row) => row.session_id === sessionId).reduce((acc, row) => Math.max(acc, row.idx), -1);
      return { rows: [{ next_idx: max + 1 } as T] };
    }

    if (text.includes("INSERT INTO")) {
      this.rows.push({
        session_id: values?.[0] as string,
        idx: values?.[1] as number,
        role: values?.[2] as string,
        content: values?.[3] as string,
        name: (values?.[4] as string | null) ?? null,
        timestamp: values?.[5] as number,
        metadata: (values?.[6] as Record<string, unknown> | null) ?? null
      });
      return { rows: [] as T[] };
    }

    if (text.includes("WHERE session_id = $1") && text.includes("ORDER BY idx")) {
      const sessionId = values?.[0] as string;
      const result = this.rows.filter((row) => row.session_id === sessionId).sort((a, b) => a.idx - b.idx);
      return { rows: result as T[] };
    }

    if (text.startsWith("DELETE")) {
      const sessionId = values?.[0] as string;
      for (let index = this.rows.length - 1; index >= 0; index -= 1) {
        if (this.rows[index]?.session_id === sessionId) {
          this.rows.splice(index, 1);
        }
      }
      return { rows: [] as T[] };
    }

    return { rows: [] as T[] };
  }
}

describe("Postgres memory adapter", () => {
  test("appends and loads session", async () => {
    const adapter = createPostgresMemoryAdapter({ pool: new FakePool() });

    await adapter.appendMessage("chat-1", {
      role: "user",
      content: "hello",
      timestamp: 1
    });

    const session = await adapter.getSession("chat-1");
    expect(session.messages[0]?.content).toBe("hello");
  });

  test("setSession replaces old messages and clearSession removes them", async () => {
    const pool = new FakePool();
    const adapter = createPostgresMemoryAdapter({ pool });

    await adapter.appendMessage("chat-2", {
      role: "user",
      content: "old",
      timestamp: 1
    });

    await adapter.setSession({
      sessionId: "chat-2",
      messages: [
        {
          role: "assistant",
          content: "new",
          timestamp: 2
        }
      ]
    });

    let session = await adapter.getSession("chat-2");
    expect(session.messages).toHaveLength(1);
    expect(session.messages[0]?.content).toBe("new");

    await adapter.clearSession("chat-2");
    session = await adapter.getSession("chat-2");
    expect(session.messages).toHaveLength(0);
  });

  test("supports health checks and table auto-create toggle", async () => {
    const pool = new FakePool();
    const adapterNoCreate = createPostgresMemoryAdapter({
      pool,
      autoCreateTable: false
    });

    await adapterNoCreate.appendMessage("chat-3", {
      role: "user",
      content: "hello",
      timestamp: 1
    });
    expect(pool.queries.some((query) => query.includes("CREATE TABLE"))).toBe(false);

    pool.failHealth = true;
    await expect(adapterNoCreate.healthCheck()).resolves.toEqual({
      ok: false,
      details: "pg-down"
    });
  });
});

import type { MemoryAdapter, MemoryMessage, MemorySession } from "./types";

export class InMemoryMemoryAdapter implements MemoryAdapter {
  private readonly sessions = new Map<string, MemorySession>();

  async getSession(sessionId: string): Promise<MemorySession> {
    return this.sessions.get(sessionId) ?? { sessionId, messages: [] };
  }

  async setSession(session: MemorySession): Promise<void> {
    this.sessions.set(session.sessionId, session);
  }

  async appendMessage(sessionId: string, message: MemoryMessage): Promise<void> {
    const session = (await this.getSession(sessionId)) ?? { sessionId, messages: [] };
    session.messages.push(message);
    this.sessions.set(sessionId, session);
  }

  async clearSession(sessionId: string): Promise<void> {
    this.sessions.delete(sessionId);
  }

  async healthCheck(): Promise<{ ok: boolean; details?: string }> {
    return { ok: true, details: "in-memory" };
  }
}

export function createMemoryAdapter(adapter?: MemoryAdapter): MemoryAdapter {
  return adapter ?? new InMemoryMemoryAdapter();
}
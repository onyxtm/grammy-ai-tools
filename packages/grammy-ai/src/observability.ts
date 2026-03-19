import { SpanStatusCode, trace } from "@opentelemetry/api";
import type { EventPayload, LoggerEvent, ObservabilityConfig } from "./types";

export type EventSubscriber = (event: EventPayload) => void;

export class AiEventBus {
  private readonly listeners = new Set<EventSubscriber>();

  subscribe(listener: EventSubscriber): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(event: EventPayload): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}

export class Observability {
  private readonly tracer;
  readonly events = new AiEventBus();

  constructor(private readonly config: ObservabilityConfig = {}) {
    this.tracer = trace.getTracer(config.serviceName ?? "@onyxtm/grammy-ai");
  }

  async withSpan<T>(
    name: string,
    attributes: Record<string, string | number | boolean>,
    fn: () => Promise<T>
  ): Promise<T> {
    return this.tracer.startActiveSpan(name, { attributes }, async (span) => {
      try {
        const result = await fn();
        span.setStatus({ code: SpanStatusCode.OK });
        return result;
      } catch (error) {
        span.recordException(error as Error);
        span.setStatus({ code: SpanStatusCode.ERROR });
        this.log({
          level: "error",
          message: `Span failed: ${name}`,
          error
        });
        throw error;
      } finally {
        span.end();
      }
    });
  }

  log(event: LoggerEvent): void {
    const payload = this.config.redact
      ? this.config.redact({
          level: event.level,
          message: event.message,
          requestId: event.requestId,
          sessionId: event.sessionId,
          error: event.error,
          metadata: event.metadata
        })
      : {
          level: event.level,
          message: event.message,
          requestId: event.requestId,
          sessionId: event.sessionId,
          error: event.error,
          metadata: event.metadata
        };

    if (this.config.logger) {
      this.config.logger({
        level: String(payload.level) as LoggerEvent["level"],
        message: String(payload.message),
        requestId: payload.requestId as string | undefined,
        sessionId: payload.sessionId as string | undefined,
        error: payload.error,
        metadata: payload.metadata as Record<string, unknown> | undefined
      });
      return;
    }

    const serialized = JSON.stringify(payload);
    if (event.level === "error") {
      console.error(serialized);
      return;
    }

    if (event.level === "warn") {
      console.warn(serialized);
      return;
    }

    console.log(serialized);
  }

  emit(event: EventPayload): void {
    this.events.emit(event);
  }
}

export function createObservability(config: ObservabilityConfig = {}): Observability {
  return new Observability(config);
}

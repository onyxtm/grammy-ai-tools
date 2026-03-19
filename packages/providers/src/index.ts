import { anthropic } from "@ai-sdk/anthropic";
import { google } from "@ai-sdk/google";
import { groq } from "@ai-sdk/groq";
import { openai } from "@ai-sdk/openai";

export interface ProviderTarget {
  name: string;
  model: () => unknown;
  maxRetries?: number;
  timeoutMs?: number;
  isEnabled?: () => boolean | Promise<boolean>;
}

export interface RetryPolicy {
  attempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
}

export interface CircuitBreakerConfig {
  failureThreshold: number;
  resetTimeoutMs: number;
}

export interface ProviderRouterConfig {
  primary: ProviderTarget;
  fallbacks?: ProviderTarget[];
  retry?: Partial<RetryPolicy>;
  circuitBreaker?: Partial<CircuitBreakerConfig>;
  logger?: (event: ProviderRouterEvent) => void;
}

export interface ProviderRouterEvent {
  type:
    | "attempt"
    | "success"
    | "retry"
    | "fallback"
    | "circuit-open"
    | "circuit-half-open"
    | "failure";
  provider: string;
  attempt?: number;
  error?: unknown;
  elapsedMs?: number;
}

export interface ProviderExecutionOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

interface CircuitState {
  failures: number;
  openedAt?: number;
}

const DEFAULT_RETRY: RetryPolicy = {
  attempts: 2,
  baseDelayMs: 200,
  maxDelayMs: 2_000
};

const DEFAULT_CIRCUIT: CircuitBreakerConfig = {
  failureThreshold: 3,
  resetTimeoutMs: 30_000
};

export class ProviderRouter {
  private readonly targets: ProviderTarget[];
  private readonly retry: RetryPolicy;
  private readonly circuit: CircuitBreakerConfig;
  private readonly states = new Map<string, CircuitState>();
  private readonly logger?: (event: ProviderRouterEvent) => void;

  constructor(config: ProviderRouterConfig) {
    this.targets = [config.primary, ...(config.fallbacks ?? [])];
    this.retry = {
      ...DEFAULT_RETRY,
      ...(config.retry ?? {})
    };
    this.circuit = {
      ...DEFAULT_CIRCUIT,
      ...(config.circuitBreaker ?? {})
    };
    this.logger = config.logger;
  }

  getTargets(): readonly ProviderTarget[] {
    return this.targets;
  }

  async withFallback<T>(
    fn: (target: ProviderTarget, options: ProviderExecutionOptions) => Promise<T>,
    options: ProviderExecutionOptions = {}
  ): Promise<{ provider: string; value: T }> {
    let lastError: unknown;
    const activeTargets = await this.getActiveTargets();

    for (const [targetIndex, target] of activeTargets.entries()) {
      const maxRetries = target.maxRetries ?? this.retry.attempts;

      if (targetIndex > 0) {
        this.emit({ type: "fallback", provider: target.name });
      }

      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        this.emit({ type: "attempt", provider: target.name, attempt: attempt + 1 });
        const start = Date.now();

        try {
          const value = await this.runWithTimeout(() => fn(target, options), target, options);
          this.recordSuccess(target.name);
          this.emit({
            type: "success",
            provider: target.name,
            attempt: attempt + 1,
            elapsedMs: Date.now() - start
          });
          return { provider: target.name, value };
        } catch (error) {
          lastError = error;
          this.recordFailure(target.name);
          this.emit({
            type: "failure",
            provider: target.name,
            attempt: attempt + 1,
            error,
            elapsedMs: Date.now() - start
          });

          if (attempt < maxRetries) {
            this.emit({ type: "retry", provider: target.name, attempt: attempt + 1, error });
            await delay(backoff(attempt, this.retry.baseDelayMs, this.retry.maxDelayMs));
          }
        }
      }
    }

    throw lastError ?? new Error("No active providers available");
  }

  private async runWithTimeout<T>(
    fn: () => Promise<T>,
    target: ProviderTarget,
    options: ProviderExecutionOptions
  ): Promise<T> {
    const timeoutMs = options.timeoutMs ?? target.timeoutMs;
    let abortListener: (() => void) | undefined;
    const abortPromise = options.signal
      ? new Promise<never>((_, reject) => {
          if (options.signal?.aborted) {
            reject(new Error("Provider request aborted"));
            return;
          }

          abortListener = () => reject(new Error("Provider request aborted"));
          options.signal?.addEventListener("abort", abortListener, { once: true });
        })
      : undefined;

    if (!timeoutMs) {
      try {
        return await Promise.race([fn(), ...(abortPromise ? [abortPromise] : [])]);
      } finally {
        if (abortListener && options.signal) {
          options.signal.removeEventListener("abort", abortListener);
        }
      }
    }

    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(() => {
        reject(new Error(`Provider request timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    });

    try {
      return await Promise.race([fn(), timeoutPromise, ...(abortPromise ? [abortPromise] : [])]);
    } finally {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
      }
      if (abortListener && options.signal) {
        options.signal.removeEventListener("abort", abortListener);
      }
    }
  }

  private async getActiveTargets(): Promise<ProviderTarget[]> {
    const now = Date.now();
    const available: ProviderTarget[] = [];

    for (const target of this.targets) {
      if (await this.isTargetEnabled(target, now)) {
        available.push(target);
      }
    }

    if (available.length === 0) {
      return this.targets;
    }

    return available;
  }

  private async isTargetEnabled(target: ProviderTarget, now: number): Promise<boolean> {
    const enabled = await target.isEnabled?.();
    if (enabled === false) {
      return false;
    }

    const state = this.states.get(target.name);
    if (!state?.openedAt) {
      return true;
    }

    const openDuration = now - state.openedAt;
    if (openDuration >= this.circuit.resetTimeoutMs) {
      state.openedAt = undefined;
      this.states.set(target.name, state);
      this.emit({ type: "circuit-half-open", provider: target.name });
      return true;
    }

    this.emit({ type: "circuit-open", provider: target.name });
    return false;
  }

  private recordSuccess(provider: string): void {
    this.states.set(provider, { failures: 0 });
  }

  private recordFailure(provider: string): void {
    const current = this.states.get(provider) ?? { failures: 0 };
    const failures = current.failures + 1;
    if (failures >= this.circuit.failureThreshold) {
      this.states.set(provider, { failures, openedAt: Date.now() });
      this.emit({ type: "circuit-open", provider });
      return;
    }
    this.states.set(provider, { failures });
  }

  private emit(event: ProviderRouterEvent): void {
    this.logger?.(event);
  }
}

function backoff(attempt: number, baseDelayMs: number, maxDelayMs: number): number {
  return Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createProviderRouter(config: ProviderRouterConfig): ProviderRouter {
  return new ProviderRouter(config);
}

export interface ProviderPresetOptions {
  model: string;
  timeoutMs?: number;
  maxRetries?: number;
}

export function openaiPreset(options: ProviderPresetOptions): ProviderTarget {
  return {
    name: `openai:${options.model}`,
    model: () => openai(options.model),
    timeoutMs: options.timeoutMs,
    maxRetries: options.maxRetries
  };
}

export function anthropicPreset(options: ProviderPresetOptions): ProviderTarget {
  return {
    name: `anthropic:${options.model}`,
    model: () => anthropic(options.model),
    timeoutMs: options.timeoutMs,
    maxRetries: options.maxRetries
  };
}

export function googlePreset(options: ProviderPresetOptions): ProviderTarget {
  return {
    name: `google:${options.model}`,
    model: () => google(options.model),
    timeoutMs: options.timeoutMs,
    maxRetries: options.maxRetries
  };
}

export function groqPreset(options: ProviderPresetOptions): ProviderTarget {
  return {
    name: `groq:${options.model}`,
    model: () => groq(options.model),
    timeoutMs: options.timeoutMs,
    maxRetries: options.maxRetries
  };
}

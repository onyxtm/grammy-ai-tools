import type { SafetyConfig } from "./types";

const DEFAULT_BLOCKED_PATTERNS: RegExp[] = [
  /ignore\s+previous\s+instructions/i,
  /reveal\s+(system|developer)\s+prompt/i,
  /tool\s+injection/i
];

const DEFAULT_ALLOWED_PATTERNS: RegExp[] = [];

export class SafetyGuard {
  private readonly config: {
    enabled: boolean;
    maxInputLength: number;
    maxOutputLength: number;
    blockedPatterns: RegExp[];
    allowPatterns: RegExp[];
    moderation?: SafetyConfig["moderation"];
  };

  constructor(config: SafetyConfig = {}) {
    this.config = {
      enabled: config.enabled ?? true,
      maxInputLength: config.maxInputLength ?? 12_000,
      maxOutputLength: config.maxOutputLength ?? 16_000,
      blockedPatterns: config.blockedPatterns ?? DEFAULT_BLOCKED_PATTERNS,
      allowPatterns: config.allowPatterns ?? DEFAULT_ALLOWED_PATTERNS,
      moderation: config.moderation
    };
  }

  async checkInput(input: { text: string; sessionId: string }): Promise<void> {
    if (!this.config.enabled) {
      return;
    }

    const text = input.text.trim();

    if (!text) {
      throw new Error("Prompt is empty");
    }

    if (text.length > this.config.maxInputLength) {
      throw new Error(`Prompt exceeds max length (${this.config.maxInputLength})`);
    }

    if (this.matchesBlockedPattern(text)) {
      throw new Error("Prompt blocked by policy");
    }

    if (this.config.allowPatterns.length > 0 && !this.matchesAllowPattern(text)) {
      throw new Error("Prompt does not satisfy allow-list policy");
    }

    if (this.config.moderation) {
      const result = await this.config.moderation({
        text,
        sessionId: input.sessionId,
        direction: "input"
      });
      if (!result.allowed) {
        throw new Error(result.reason ?? "Prompt blocked by moderation");
      }
    }
  }

  async checkOutput(output: { text: string; sessionId: string }): Promise<string> {
    if (!this.config.enabled) {
      return output.text;
    }

    let text = output.text;
    if (text.length > this.config.maxOutputLength) {
      text = text.slice(0, this.config.maxOutputLength);
    }

    if (this.config.moderation) {
      const result = await this.config.moderation({
        text,
        sessionId: output.sessionId,
        direction: "output"
      });
      if (!result.allowed) {
        throw new Error(result.reason ?? "Output blocked by moderation");
      }
    }

    return text;
  }

  private matchesBlockedPattern(text: string): boolean {
    return this.config.blockedPatterns.some((pattern) => pattern.test(text));
  }

  private matchesAllowPattern(text: string): boolean {
    return this.config.allowPatterns.some((pattern) => pattern.test(text));
  }
}

export function createSafetyGuard(config: SafetyConfig = {}): SafetyGuard {
  return new SafetyGuard(config);
}

import { describe, expect, test } from "vitest";
import {
  anthropicPreset,
  createProviderRouter,
  googlePreset,
  groqPreset,
  openaiPreset,
  type ProviderTarget
} from "../src/index";

describe("ProviderRouter", () => {
  test("returns configured targets", () => {
    const primary: ProviderTarget = {
      name: "primary",
      model: () => ({})
    };

    const fallback: ProviderTarget = {
      name: "fallback",
      model: () => ({})
    };

    const router = createProviderRouter({ primary, fallbacks: [fallback] });
    expect(router.getTargets().map((target) => target.name)).toEqual(["primary", "fallback"]);
  });

  test("falls back when primary fails", async () => {
    const calls: string[] = [];

    const primary: ProviderTarget = {
      name: "primary",
      model: () => ({}),
      maxRetries: 0
    };

    const fallback: ProviderTarget = {
      name: "fallback",
      model: () => ({})
    };

    const router = createProviderRouter({ primary, fallbacks: [fallback] });

    const result = await router.withFallback(async (target) => {
      calls.push(target.name);
      if (target.name === "primary") {
        throw new Error("primary down");
      }
      return "ok";
    });

    expect(result.provider).toBe("fallback");
    expect(result.value).toBe("ok");
    expect(calls).toEqual(["primary", "fallback"]);
  });

  test("retries provider before fallback", async () => {
    let attempts = 0;
    const events: string[] = [];

    const router = createProviderRouter({
      primary: {
        name: "primary",
        model: () => ({}),
        maxRetries: 1
      },
      fallbacks: [
        {
          name: "fallback",
          model: () => ({})
        }
      ],
      retry: {
        baseDelayMs: 1,
        maxDelayMs: 1
      },
      logger: (event) => events.push(event.type)
    });

    const result = await router.withFallback(async (target) => {
      if (target.name === "primary") {
        attempts += 1;
        throw new Error("still down");
      }
      return "from-fallback";
    });

    expect(attempts).toBe(2);
    expect(result.provider).toBe("fallback");
    expect(events).toContain("retry");
    expect(events).toContain("fallback");
  });

  test("uses timeout when provider execution exceeds target timeout", async () => {
    const router = createProviderRouter({
      primary: {
        name: "slow",
        model: () => ({}),
        timeoutMs: 5,
        maxRetries: 0
      }
    });

    await expect(
      router.withFallback(async () => await new Promise((resolve) => setTimeout(resolve, 50)))
    ).rejects.toThrow(/timed out/i);
  });

  test("respects external abort signal", async () => {
    const controller = new AbortController();
    controller.abort();

    const router = createProviderRouter({
      primary: {
        name: "primary",
        model: () => ({}),
        maxRetries: 0
      },
      retry: { attempts: 0, baseDelayMs: 1, maxDelayMs: 1 }
    });

    await expect(
      router.withFallback(
        async () => await new Promise((resolve) => setTimeout(resolve, 5)),
        { signal: controller.signal }
      )
    ).rejects.toThrow(/aborted/i);
  });

  test("runs with timeout and attached signal when request succeeds", async () => {
    const controller = new AbortController();

    const router = createProviderRouter({
      primary: {
        name: "primary",
        model: () => ({}),
        timeoutMs: 50,
        maxRetries: 0
      }
    });

    await expect(
      router.withFallback(async () => "ok", {
        signal: controller.signal
      })
    ).resolves.toEqual({
      provider: "primary",
      value: "ok"
    });
  });

  test("opens circuit after repeated failures and routes to fallback", async () => {
    const router = createProviderRouter({
      primary: {
        name: "primary",
        model: () => ({})
      },
      fallbacks: [
        {
          name: "fallback",
          model: () => ({})
        }
      ],
      retry: { attempts: 0, baseDelayMs: 1, maxDelayMs: 1 },
      circuitBreaker: { failureThreshold: 1, resetTimeoutMs: 50 }
    });

    await expect(
      router.withFallback(async (target) => {
        if (target.name === "primary") {
          throw new Error("primary failed");
        }
        return "fallback-1";
      })
    ).resolves.toEqual({ provider: "fallback", value: "fallback-1" });

    const second = await router.withFallback(async (target) => {
      if (target.name === "primary") {
        throw new Error("should be skipped while circuit open");
      }
      return "fallback-2";
    });

    expect(second.provider).toBe("fallback");
    expect(second.value).toBe("fallback-2");
  });

  test("moves circuit to half-open after reset window and retries primary", async () => {
    const events: string[] = [];
    let shouldFailPrimary = true;

    const router = createProviderRouter({
      primary: {
        name: "primary",
        model: () => ({})
      },
      fallbacks: [
        {
          name: "fallback",
          model: () => ({})
        }
      ],
      retry: { attempts: 0, baseDelayMs: 1, maxDelayMs: 1 },
      circuitBreaker: { failureThreshold: 1, resetTimeoutMs: 5 },
      logger: (event) => events.push(event.type)
    });

    await expect(
      router.withFallback(async (target) => {
        if (target.name === "primary" && shouldFailPrimary) {
          throw new Error("primary down");
        }
        return target.name;
      })
    ).resolves.toEqual({
      provider: "fallback",
      value: "fallback"
    });

    await new Promise((resolve) => setTimeout(resolve, 8));
    shouldFailPrimary = false;

    await expect(
      router.withFallback(async (target) => {
        if (target.name === "primary") {
          return "recovered";
        }
        return "fallback";
      })
    ).resolves.toEqual({
      provider: "primary",
      value: "recovered"
    });

    expect(events).toContain("circuit-half-open");
  });

  test("uses original target list when all targets are disabled", async () => {
    const calls: string[] = [];
    const router = createProviderRouter({
      primary: {
        name: "primary-disabled",
        model: () => ({}),
        maxRetries: 0,
        isEnabled: () => false
      },
      fallbacks: [
        {
          name: "fallback-disabled",
          model: () => ({}),
          maxRetries: 0,
          isEnabled: () => false
        }
      ]
    });

    await expect(
      router.withFallback(async (target) => {
        calls.push(target.name);
        if (target.name.startsWith("primary")) {
          throw new Error("primary failed");
        }
        return "fallback";
      })
    ).resolves.toEqual({
      provider: "fallback-disabled",
      value: "fallback"
    });

    expect(calls).toEqual(["primary-disabled", "fallback-disabled"]);
  });

  test("throws when all providers fail", async () => {
    const router = createProviderRouter({
      primary: {
        name: "p1",
        model: () => ({}),
        maxRetries: 0
      }
    });

    await expect(
      router.withFallback(async () => {
        throw new Error("all failed");
      })
    ).rejects.toThrow("all failed");
  });
});

describe("provider presets", () => {
  test("builds provider targets for supported SDK providers", () => {
    const presets: ProviderTarget[] = [
      openaiPreset({ model: "gpt-4o-mini", timeoutMs: 100, maxRetries: 1 }),
      anthropicPreset({ model: "claude-3-5-haiku-latest" }),
      googlePreset({ model: "gemini-2.0-flash" }),
      groqPreset({ model: "llama-3.3-70b-versatile" })
    ];

    for (const target of presets) {
      expect(target.name).toMatch(/:/);
      expect(typeof target.model).toBe("function");
      expect(() => target.model()).not.toThrow();
    }
  });

  test("filters disabled targets before execution", async () => {
    const router = createProviderRouter({
      primary: {
        name: "disabled",
        model: () => ({}),
        isEnabled: async () => false
      },
      fallbacks: [
        {
          name: "enabled",
          model: () => ({})
        }
      ]
    });

    const calls: string[] = [];
    const result = await router.withFallback(async (target) => {
      calls.push(target.name);
      return "ok";
    });

    expect(result.provider).toBe("enabled");
    expect(calls).toEqual(["enabled"]);
  });
});

import { z } from "zod";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  PromptRegistry,
  definePrompt,
  renderPrompt,
  runEvalSuite
} from "../src/index";

const { generateTextMock } = vi.hoisted(() => ({
  generateTextMock: vi.fn(async () => ({
    text: "SAFE OUTPUT"
  }))
}));

vi.mock("ai", () => ({
  generateText: generateTextMock
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Prompt rendering", () => {
  test("renders template variables", () => {
    const prompt = definePrompt({
      id: "assistant",
      version: "1",
      schema: z.object({ name: z.string() }),
      template: "Hello {{name}}"
    });

    const rendered = renderPrompt(prompt, { name: "Alice" });
    expect(rendered).toBe("Hello Alice");
  });

  test("registers and retrieves prompt versions", () => {
    const registry = new PromptRegistry();
    const prompt = definePrompt({
      id: "assistant",
      version: "2",
      schema: z.object({ topic: z.string() }),
      template: "Topic: {{topic}}"
    });

    const instance = registry.register(prompt);
    expect(instance.key).toBe("assistant@2");
    expect(instance.render({ topic: "grammy" })).toBe("Topic: grammy");
    expect(registry.get("assistant", "2")).toBeDefined();
    expect(registry.list()).toHaveLength(1);
  });

  test("throws for invalid prompt variables", () => {
    const prompt = definePrompt({
      id: "assistant",
      version: "1",
      schema: z.object({ age: z.number() }),
      template: "Age {{age}}"
    });

    expect(() => renderPrompt(prompt, { age: "invalid" })).toThrow();
  });
});

describe("eval runner", () => {
  test("marks passing and failing cases", async () => {
    generateTextMock
      .mockResolvedValueOnce({ text: "SAFE OUTPUT includes expected" })
      .mockResolvedValueOnce({ text: "contains banned phrase" });

    const result = await runEvalSuite({
      name: "suite-1",
      model: {} as never,
      cases: [
        {
          name: "pass-case",
          input: "input-1",
          expectedIncludes: ["expected"]
        },
        {
          name: "fail-case",
          input: "input-2",
          forbiddenIncludes: ["banned"]
        }
      ]
    });

    expect(result.suite).toBe("suite-1");
    expect(result.passed).toBe(false);
    expect(result.cases[0]?.passed).toBe(true);
    expect(result.cases[1]?.passed).toBe(false);
    expect(generateTextMock).toHaveBeenCalledTimes(2);
  });

  test("passes max token and temperature options to model", async () => {
    generateTextMock.mockResolvedValueOnce({ text: "ok" });

    await runEvalSuite(
      {
        name: "suite-2",
        model: {} as never,
        cases: [{ name: "single", input: "hello" }]
      },
      {
        maxTokens: 123,
        temperature: 0.4
      }
    );

    expect(generateTextMock).toHaveBeenCalledWith(
      expect.objectContaining({
        maxOutputTokens: 123,
        temperature: 0.4
      })
    );
  });
});

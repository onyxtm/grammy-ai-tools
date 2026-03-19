import { generateText } from "ai";
import type { z } from "zod";

export interface PromptDefinition<TSchema extends z.ZodTypeAny> {
  id: string;
  version: string;
  description?: string;
  schema: TSchema;
  template: string;
}

export interface PromptInstance {
  key: string;
  id: string;
  version: string;
  render: (variables: Record<string, unknown>) => string;
}

export class PromptRegistry {
  private readonly prompts = new Map<string, PromptDefinition<z.ZodTypeAny>>();

  register<TSchema extends z.ZodTypeAny>(definition: PromptDefinition<TSchema>): PromptInstance {
    const key = `${definition.id}@${definition.version}`;
    this.prompts.set(key, definition);

    return {
      key,
      id: definition.id,
      version: definition.version,
      render: (variables) => renderPrompt(definition, variables)
    };
  }

  get(id: string, version: string): PromptDefinition<z.ZodTypeAny> | undefined {
    return this.prompts.get(`${id}@${version}`);
  }

  list(): PromptDefinition<z.ZodTypeAny>[] {
    return [...this.prompts.values()];
  }
}

export function definePrompt<TSchema extends z.ZodTypeAny>(
  definition: PromptDefinition<TSchema>
): PromptDefinition<TSchema> {
  return definition;
}

export function renderPrompt<TSchema extends z.ZodTypeAny>(
  definition: PromptDefinition<TSchema>,
  variables: unknown
): string {
  const parsed = definition.schema.parse(variables) as Record<string, unknown>;
  let rendered = definition.template;

  for (const [key, value] of Object.entries(parsed)) {
    rendered = rendered.replaceAll(`{{${key}}}`, String(value));
  }

  return rendered;
}

export interface EvalCase {
  name: string;
  input: string;
  expectedIncludes?: string[];
  forbiddenIncludes?: string[];
}

export interface EvalSuite {
  name: string;
  model: unknown;
  cases: EvalCase[];
}

export interface EvalResult {
  suite: string;
  passed: boolean;
  cases: Array<{
    name: string;
    output: string;
    passed: boolean;
    failures: string[];
  }>;
}

export interface EvalRunnerOptions {
  maxTokens?: number;
  temperature?: number;
}

export async function runEvalSuite(
  suite: EvalSuite,
  options: EvalRunnerOptions = {}
): Promise<EvalResult> {
  const results = [] as EvalResult["cases"];

  for (const testCase of suite.cases) {
    const output = await runModel(suite.model, testCase.input, options);
    const failures: string[] = [];

    for (const expected of testCase.expectedIncludes ?? []) {
      if (!output.includes(expected)) {
        failures.push(`Expected output to include: ${expected}`);
      }
    }

    for (const forbidden of testCase.forbiddenIncludes ?? []) {
      if (output.includes(forbidden)) {
        failures.push(`Output should not include: ${forbidden}`);
      }
    }

    results.push({
      name: testCase.name,
      output,
      passed: failures.length === 0,
      failures
    });
  }

  return {
    suite: suite.name,
    passed: results.every((result) => result.passed),
    cases: results
  };
}

async function runModel(model: unknown, input: string, options: EvalRunnerOptions): Promise<string> {
  const { text } = await generateText({
    model: model as never,
    prompt: input,
    maxOutputTokens: options.maxTokens,
    temperature: options.temperature
  });

  return text;
}

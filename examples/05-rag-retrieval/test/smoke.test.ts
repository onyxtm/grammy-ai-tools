import { describe, expect, test } from "vitest";
import { buildScenario } from "../src/main";

describe("smoke", () => {
  test("builds scenario metadata", () => {
    const scenario = buildScenario();
    expect(scenario.name).toBeTruthy();
    expect(scenario.description).toBeTruthy();
  });
});
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { runCli, sanitizeProjectName, scaffoldProject } from "../src/index";

const createdDirs: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(
    createdDirs.splice(0, createdDirs.length).map(async (dir) => {
      await rm(dir, { recursive: true, force: true });
    })
  );
});

describe("sanitizeProjectName", () => {
  test("normalizes values", () => {
    expect(sanitizeProjectName(" My Bot !! ")).toBe("my-bot");
  });
});

describe("scaffoldProject", () => {
  test("creates project from basic template and replaces tokens", async () => {
    const root = await mkdtemp(join(tmpdir(), "grammy-ai-basic-"));
    createdDirs.push(root);

    const previousCwd = process.cwd();
    process.chdir(root);
    try {
      await scaffoldProject({
        projectName: "My Fancy Bot",
        template: "basic-polling"
      });
    } finally {
      process.chdir(previousCwd);
    }

    const pkg = JSON.parse(
      await readFile(join(root, "my-fancy-bot", "package.json"), "utf-8")
    ) as { name: string };
    const readme = await readFile(join(root, "my-fancy-bot", "README.md"), "utf-8");

    expect(pkg.name).toBe("my-fancy-bot");
    expect(readme).toContain("my-fancy-bot");
  });

  test("creates project from webhook template", async () => {
    const root = await mkdtemp(join(tmpdir(), "grammy-ai-webhook-"));
    createdDirs.push(root);

    const previousCwd = process.cwd();
    process.chdir(root);
    try {
      await scaffoldProject({
        projectName: "WebhookBot",
        template: "webhook"
      });
    } finally {
      process.chdir(previousCwd);
    }

    const source = await readFile(join(root, "webhookbot", "src", "main.ts"), "utf-8");
    expect(source).toContain("webhookCallback");
  });

  test("runCli scaffolds project and logs success", async () => {
    const root = await mkdtemp(join(tmpdir(), "grammy-ai-cli-success-"));
    createdDirs.push(root);

    const previousCwd = process.cwd();
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    process.chdir(root);
    try {
      await runCli(["node", "create-grammy-ai", "CliBot", "--template", "basic-polling"]);
    } finally {
      process.chdir(previousCwd);
    }

    const readme = await readFile(join(root, "clibot", "README.md"), "utf-8");
    expect(readme).toContain("clibot");
    expect(logSpy).toHaveBeenCalledWith("Project CliBot created.");
  });

  test("runCli rejects invalid template values", async () => {
    await expect(
      runCli(["node", "create-grammy-ai", "BadBot", "--template", "invalid"])
    ).rejects.toThrow(/Invalid template/i);
  });
});

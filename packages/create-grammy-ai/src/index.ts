#!/usr/bin/env node
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Command } from "commander";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const templatesDir = resolve(__dirname, "../templates");

export interface ScaffoldOptions {
  projectName: string;
  template: "basic-polling" | "webhook";
}

export async function scaffoldProject(options: ScaffoldOptions): Promise<void> {
  const projectName = sanitizeProjectName(options.projectName);
  const destination = resolve(process.cwd(), projectName);
  const templatePath = join(templatesDir, options.template);

  await mkdir(destination, { recursive: true });
  await cp(templatePath, destination, { recursive: true });

  await replaceTokens(join(destination, "package.json"), {
    "__PROJECT_NAME__": projectName
  });

  await replaceTokens(join(destination, "README.md"), {
    "__PROJECT_NAME__": projectName
  });
}

async function replaceTokens(filePath: string, tokens: Record<string, string>): Promise<void> {
  let content = await readFile(filePath, "utf-8");

  for (const [key, value] of Object.entries(tokens)) {
    content = content.replaceAll(key, value);
  }

  await writeFile(filePath, content);
}

export function sanitizeProjectName(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export async function runCli(argv: string[] = process.argv): Promise<void> {
  const program = new Command();

  program
    .name("create-grammy-ai")
    .description("Scaffold production-ready bots using @onyxtm/grammy-ai")
    .argument("<project-name>", "project directory name")
    .option("-t, --template <template>", "Template: basic-polling | webhook", "basic-polling")
    .action(async (projectName: string, options: { template: string }) => {
      if (options.template !== "basic-polling" && options.template !== "webhook") {
        throw new Error("Invalid template. Use basic-polling or webhook.");
      }

      await scaffoldProject({
        projectName,
        template: options.template
      });

      console.log(`Project ${projectName} created.`);
    });

  await program.parseAsync(argv);
}

/* c8 ignore next 7 */
if (import.meta.url === `file://${process.argv[1]}`) {
  runCli().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "Unexpected error";
    console.error(message);
    process.exit(1);
  });
}

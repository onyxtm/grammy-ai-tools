import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const rootDir = process.cwd();
const packagesDir = join(rootDir, "packages");

/** @type {{ name: string; dir: string; json: any }[]} */
const publishablePackages = [];
const failures = [];

for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const dir = join(packagesDir, entry.name);
  const packageJsonPath = join(dir, "package.json");
  if (!existsSync(packageJsonPath)) continue;

  const json = JSON.parse(readFileSync(packageJsonPath, "utf8"));
  if (json.private === true) continue;
  publishablePackages.push({
    name: json.name,
    dir,
    json
  });
}

function fail(pkgName, message) {
  failures.push(`[${pkgName}] ${message}`);
}

function parsePackJson(stdout, pkgName) {
  const start = stdout.indexOf("[");
  const end = stdout.lastIndexOf("]");
  if (start === -1 || end === -1 || end < start) {
    fail(pkgName, "could not parse `npm pack --dry-run --json` output");
    return null;
  }

  try {
    return JSON.parse(stdout.slice(start, end + 1));
  } catch {
    fail(pkgName, "invalid JSON output from npm pack");
    return null;
  }
}

for (const pkg of publishablePackages) {
  const pkgName = pkg.name;
  const pkgJson = pkg.json;

  if (!pkgJson.license) fail(pkgName, "missing `license` field");
  if (!pkgJson.engines?.node) fail(pkgName, "missing `engines.node` field");
  if (!existsSync(join(pkg.dir, "README.md"))) fail(pkgName, "missing package README.md");

  if (pkgName === "create-grammy-ai") {
    if (!Array.isArray(pkgJson.files) || !pkgJson.files.includes("dist")) {
      fail(pkgName, "`files` must include `dist`");
    }
    if (!Array.isArray(pkgJson.files) || !pkgJson.files.includes("templates")) {
      fail(pkgName, "`files` must include `templates`");
    }
  } else {
    if (!pkgJson.exports) fail(pkgName, "missing `exports` map");
    if (!Array.isArray(pkgJson.files) || !pkgJson.files.includes("dist")) {
      fail(pkgName, "`files` must include `dist`");
    }
  }

  const pack = spawnSync("npm pack --dry-run --json", {
    cwd: pkg.dir,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    shell: true
  });

  if (pack.error) {
    fail(pkgName, `npm pack failed to start: ${pack.error.message}`);
    continue;
  }

  if (pack.status !== 0) {
    const stderr = String(pack.stderr ?? "").trim();
    const stdout = String(pack.stdout ?? "").trim();
    fail(pkgName, `npm pack failed: ${stderr || stdout || "unknown error"}`);
    continue;
  }

  const packedJson = parsePackJson(pack.stdout, pkgName);
  if (!packedJson || !Array.isArray(packedJson) || packedJson.length === 0) {
    fail(pkgName, "empty npm pack output");
    continue;
  }

  const tarball = packedJson[0];
  const fileSet = new Set((tarball.files ?? []).map((file) => file.path));
  const requiredFiles =
    pkgName === "create-grammy-ai"
      ? [
          "README.md",
          "dist/index.js",
          "dist/index.d.ts",
          "package.json",
          "templates/basic-polling/src/main.ts",
          "templates/webhook/src/main.ts"
        ]
      : ["README.md", "dist/index.js", "dist/index.cjs", "dist/index.d.ts", "dist/index.d.cts", "package.json"];

  for (const required of requiredFiles) {
    if (!fileSet.has(required)) {
      fail(pkgName, `tarball is missing required file: ${required}`);
    }
  }
}

if (failures.length > 0) {
  console.error("Publish verification failed:");
  for (const error of failures) {
    console.error(`- ${error}`);
  }
  process.exit(1);
}

console.log(`Publish verification passed for ${publishablePackages.length} package(s).`);

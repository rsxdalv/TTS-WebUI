// Builds an example add-on and installs it into an install root, so the app lists it:
//
//   node examples/install-example.mjs hello [--root DIR]      (npm run example:hello)
//
// It copies the build to <root>/extensions-ui/<id>/ and adds (or replaces) the add-on's
// line in <root>/extensions.frontend.json. The root defaults to the repository root,
// the folder `tts-webui launch` uses when it runs from a checkout. Restart nothing:
// the app reads the list when the page loads, so reload the page.
//
// This is what an installer step would do for a real add-on (EXTENSION-MODULES.md).
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const name = args.find((a) => !a.startsWith("--"));
const rootArg = args.indexOf("--root");
const root = path.resolve(rootArg >= 0 ? args[rootArg + 1] : path.join(here, "..", ".."));
if (!name || !/^[a-z0-9][a-z0-9._-]*$/.test(name) || !existsSync(path.join(here, `ext-${name}`))) {
  console.error("usage: node examples/install-example.mjs <example> [--root DIR]   (examples: ext-<example> folders next to this file)");
  process.exit(2);
}

const dir = path.join(here, `ext-${name}`);
const build = spawnSync("npx", ["vite", "build"], { cwd: dir, stdio: "inherit", shell: process.platform === "win32" });
if (build.status !== 0) process.exit(build.status ?? 1);

const record = JSON.parse(readFileSync(path.join(dir, "dist", "addon.build.json"), "utf8"));
const dest = path.join(root, "extensions-ui", record.id);
rmSync(dest, { recursive: true, force: true });
mkdirSync(path.dirname(dest), { recursive: true });
cpSync(path.join(dir, "dist"), dest, { recursive: true });

const listFile = path.join(root, "extensions.frontend.json");
let list = { modules: [] };
try {
  list = JSON.parse(readFileSync(listFile, "utf8"));
} catch {
  // no list yet
}
const entry = {
  id: record.id,
  name: record.name || record.id,
  dir: `extensions-ui/${record.id}`,
  entry: record.entry,
  css: existsSync(path.join(dest, "style.css")) ? ["style.css"] : [],
  host_api: record.host_api,
  build: record.build,
};
list.modules = [...(list.modules ?? []).filter((m) => m.id !== record.id), entry];
writeFileSync(listFile, JSON.stringify(list, null, 2) + "\n");
console.log(`installed ${record.id} into ${dest}\nlisted in ${listFile}`);

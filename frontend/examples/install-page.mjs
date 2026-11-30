// Builds an example extension page and installs it into an install root, so the app lists it:
//
//   node examples/install-page.mjs hello [--root DIR] [--yes]      (npm run example:page)
//   node examples/install-page.mjs hello --out DIR                  builds the folder the Extension Installer page installs from
//   node examples/install-page.mjs --list [--root DIR]
//   node examples/install-page.mjs --remove <id> [--root DIR]
//
// The example is a folder ext-page-<name>/ next to this file with page.tsx (the page, built with the ui-json
// compiler as untrusted), logic.js (optional, runs in the sandbox) and extension.json (the record: the endpoints the
// page's ext: functions go to, and the permissions it asks for). The script checks the page, says what the page will
// be allowed to do, and asks. Only then does it copy the two files to <root>/extensions-pages/<id>/ and add the record
// under "pages" in <root>/extensions.frontend.json, keeping its "modules". The root defaults to the repository root.
// Reload the app's page afterwards. (Documentation/core-rewrite/EXT-PAGES.md.) The Extension Installer page (control port) does the
// same from a built folder: `--out DIR` makes that folder (page.json, logic.js, extension.json) without installing anything.
//
// This is what the installer step for a real extension page does. The yes it asks is the user's approval: the record
// it writes is all the page may ever use.
import { build } from "esbuild";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { buildPage } from "../packages/ui-json/bin/ui-json.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const value = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const root = path.resolve(value("--root") ?? path.join(here, "..", ".."));
const listFile = path.join(root, "extensions.frontend.json");

const readList = () => {
  try {
    return JSON.parse(readFileSync(listFile, "utf8"));
  } catch {
    return {};
  }
};
const writeList = (list) => writeFileSync(listFile, JSON.stringify(list, null, 2) + "\n");

if (flag("--list")) {
  for (const p of readList().pages ?? []) console.log(`${p.id}\t${p.name ?? ""}\t${p.dir}`);
  process.exit(0);
}
if (flag("--remove")) {
  const id = value("--remove");
  const list = readList();
  const before = (list.pages ?? []).length;
  list.pages = (list.pages ?? []).filter((p) => p.id !== id);
  if (list.pages.length === before) {
    console.error(`no page "${id}" is installed`);
    process.exit(1);
  }
  writeList(list);
  rmSync(path.join(root, "extensions-pages", id), { recursive: true, force: true });
  console.log(`removed ${id}`);
  process.exit(0);
}

const name = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--root");
const dir = name ? path.join(here, `ext-page-${name}`) : "";
if (!name || !/^[a-z0-9][a-z0-9._-]*$/.test(name) || !existsSync(path.join(dir, "page.tsx"))) {
  console.error("usage: node examples/install-page.mjs <example> [--root DIR] [--yes] | --list | --remove <id>   (examples: ext-page-<example> folders next to this file)");
  process.exit(2);
}

const record = JSON.parse(readFileSync(path.join(dir, "extension.json"), "utf8"));
if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(record.id ?? "")) {
  console.error("extension.json: id must be lowercase letters, digits, . _ -");
  process.exit(2);
}

// The page, checked as an untrusted page: what the app will check again when it loads it.
const built = await buildPage(path.join(dir, "page.tsx"), { trust: "untrusted" });
for (const d of built.diagnostics) console.error(`page.tsx: ${d.level} ${d.path ? d.path + ": " : ""}${d.message}`);
if (!built.ok) process.exit(1);
if (built.page.id !== record.id) {
  console.error(`the page's id is "${built.page.id}" but extension.json is for "${record.id}"`);
  process.exit(1);
}
const hasLogic = existsSync(path.join(dir, "logic.js"));
const approved = new Set(record.permissions?.host ?? []);
const askedHost = built.page.calls.host.filter((c) => !approved.has(c));
const noEndpoint = built.page.calls.ext.filter((fn) => !record.ext?.[fn]);
if (askedHost.length || noEndpoint.length || (built.page.calls.logic.length && !hasLogic)) {
  console.error(
    [
      askedHost.length ? `the page uses host:${askedHost.join(", host:")}, which extension.json does not list` : "",
      noEndpoint.length ? `the page calls ext:${noEndpoint.join(", ext:")}, which extension.json has no endpoint for` : "",
      built.page.calls.logic.length && !hasLogic ? "the page calls logic: functions and there is no logic.js" : "",
    ]
      .filter(Boolean)
      .join("\n")
  );
  process.exit(1);
}

// The wording of the prompt is the app's own (src/ext-pages/describe.ts), so the prompt and the list page say the same.
const bundled = await build({ entryPoints: [path.join(here, "..", "src", "ext-pages", "describe.ts")], bundle: true, write: false, platform: "node", format: "esm", logLevel: "silent" });
const { describeApproval } = await import("data:text/javascript;base64," + Buffer.from(bundled.outputFiles[0].text).toString("base64"));
const lines = describeApproval({ ...record, page: "", logic: hasLogic ? "logic.js" : undefined, permissions: { host: record.permissions?.host ?? [], logic: record.permissions?.logic ?? [] }, ext: record.ext ?? {} }, built.page);
console.log(`\n"${record.name ?? record.id}" (${record.id}) will be able to:`);
for (const l of lines) console.log(`  - ${l}`);
if (!flag("--yes") && !value("--out")) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question("\nInstall it? [y/N] ")).trim().toLowerCase();
  rl.close();
  if (answer !== "y" && answer !== "yes") {
    console.log("not installed");
    process.exit(1);
  }
}

const out = value("--out");
if (out) {
  // the built folder, for the Extension Installer page to check and install; nothing is installed here
  const folder = path.resolve(out);
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, "page.json"), JSON.stringify(built.page, null, 2) + "\n");
  writeFileSync(path.join(folder, "extension.json"), JSON.stringify(record, null, 2) + "\n");
  if (hasLogic) cpSync(path.join(dir, "logic.js"), path.join(folder, "logic.js"));
  console.log(`built ${record.id} into ${folder}`);
  process.exit(0);
}

const dest = path.join(root, "extensions-pages", record.id);
rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });
writeFileSync(path.join(dest, "page.json"), JSON.stringify(built.page, null, 2) + "\n");
if (hasLogic) cpSync(path.join(dir, "logic.js"), path.join(dest, "logic.js"));

const list = readList();
const entry = {
  id: record.id,
  name: record.name ?? record.id,
  dir: `extensions-pages/${record.id}`,
  page: "page.json",
  ...(hasLogic ? { logic: "logic.js" } : {}),
  ...(record.pkg ? { pkg: record.pkg } : {}),
  ...(record.nav ? { nav: record.nav } : {}),
  ext: record.ext ?? {},
  permissions: { host: record.permissions?.host ?? [], logic: record.permissions?.logic ?? [] },
};
list.pages = [...(list.pages ?? []).filter((p) => p.id !== record.id), entry];
writeList(list);
console.log(`\ninstalled ${record.id} into ${dest}\nlisted in ${listFile}`);

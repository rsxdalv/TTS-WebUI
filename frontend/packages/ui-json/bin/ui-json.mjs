#!/usr/bin/env node
// Builds a page file (TSX with the @tts-webui/ui-json runtime) into the JSON an
// extension publishes, and checks it on the way.
//
//   node packages/ui-json/bin/ui-json.mjs page.tsx [more.tsx ...] [--out DIR] [--check] [--trust trusted]
//
// The page file's default export is the tree (or a function that returns it).
// It runs once, here, on the author's machine; the JSON it leaves is data.
// Needs only esbuild, which Vite already brings.

import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(here, "../src");

/** Bundles and runs one page file. Returns { ok, page, diagnostics }. */
export async function buildPage(file, options = {}) {
  const abs = path.resolve(file);
  const result = await build({
    stdin: {
      contents: [
        `import page from ${JSON.stringify(abs)};`,
        `import { compile } from ${JSON.stringify(path.join(srcDir, "compile.ts"))};`,
        `export default async (opts) => compile(typeof page === "function" ? await page() : page, opts);`,
      ].join("\n"),
      resolveDir: path.dirname(abs),
      sourcefile: "ui-json-entry.ts",
      loader: "ts",
    },
    bundle: true,
    write: false,
    platform: "node",
    format: "esm",
    target: "node18",
    jsx: "automatic",
    jsxImportSource: "@tts-webui/ui-json",
    alias: { "@tts-webui/ui-json": srcDir },
    logLevel: "silent",
  });
  const code = result.outputFiles[0].text;
  const mod = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
  return mod.default(options);
}

const format = (file, d) => `${path.relative(process.cwd(), file)}: ${d.level} ${d.path ? d.path + ": " : ""}${d.message}`;

async function main(argv) {
  const files = [];
  let out;
  let check = false;
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") out = argv[++i];
    else if (a === "--check") check = true;
    else if (a === "--trust") options.trust = argv[++i];
    else if (a === "--help" || a === "-h") {
      console.log("usage: ui-json <page.tsx>... [--out DIR] [--check] [--trust trusted|untrusted]");
      return 0;
    } else files.push(a);
  }
  if (!files.length) {
    console.error("ui-json: no page files given (try --help)");
    return 2;
  }
  let failed = false;
  for (const f of files) {
    let r;
    try {
      r = await buildPage(f, options);
    } catch (e) {
      console.error(`${path.relative(process.cwd(), f)}: could not run the page file: ${e.message}`);
      failed = true;
      continue;
    }
    for (const d of r.diagnostics) console.error(format(f, d));
    if (!r.ok) {
      failed = true;
      continue;
    }
    if (check) continue;
    const target = path.join(out ?? path.dirname(path.resolve(f)), path.basename(f).replace(/\.[^.]+$/, "") + ".json");
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, JSON.stringify(r.page, null, 2) + "\n");
    console.log(`${path.relative(process.cwd(), f)} -> ${path.relative(process.cwd(), target)}`);
  }
  return failed ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((c) => process.exit(c));
}

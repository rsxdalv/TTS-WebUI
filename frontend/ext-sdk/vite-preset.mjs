// The build preset of an add-on module (lane C, documentation/core-rewrite/EXTENSION-MODULES.md).
//
//   // vite.config.mjs of the add-on
//   import { defineAddon } from "<path to frontend>/ext-sdk/vite-preset.mjs";
//   export default defineAddon({ id: "hello", name: "Hello add-on", root: import.meta.dirname });
//
// The build leaves `react`, `react-dom`, `react-router-dom` and
// `@tts-webui/host` as imports: the page's import map answers them with the
// app's own modules (one React, one router, one copy of every store). The
// output is dist/index.js (+ dist/style.css when the add-on has styles) and
// dist/addon.build.json, which records what the add-on was built against; the
// installer copies those values into extensions.frontend.json.
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readdirSync, renameSync, writeFileSync } from "node:fs";
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

/** The contract number of the host API (HOST_API in src/ext-host/registry.ts). */
export const HOST_API = 1;

const frontendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** The build id of the host this add-on is built against: TTS_HOST_BUILD, else the commit of the frontend checkout. */
export function hostBuildId() {
  if (process.env.TTS_HOST_BUILD) return process.env.TTS_HOST_BUILD;
  try {
    return execSync("git rev-parse --short HEAD", { cwd: frontendDir, stdio: ["ignore", "pipe", "ignore"] }).toString().trim() || "dev";
  } catch {
    return "dev";
  }
}

export const EXTERNALS = ["react", "react/jsx-runtime", "react-dom", "react-router-dom", "@tts-webui/host"];

export function defineAddon({ id, name = id, root, entry = "src/index.tsx", outDir = "dist" }) {
  return defineConfig({
    root,
    plugins: [
      tailwindcss(),
      {
        name: "tts-addon-build-record",
        writeBundle(opts) {
          const dir = opts.dir ?? path.resolve(root, outDir);
          // Vite 6 names the library's stylesheet after the package; the manifest says style.css.
          for (const f of readdirSync(dir)) if (f.endsWith(".css") && f !== "style.css") renameSync(path.join(dir, f), path.join(dir, "style.css"));
          writeFileSync(
            path.join(dir, "addon.build.json"),
            JSON.stringify({ id, name, host_api: HOST_API, build: hostBuildId(), entry: "index.js" }, null, 2) + "\n"
          );
        },
      },
    ],
    // The automatic runtime imports react/jsx-runtime, which is one of the externals.
    esbuild: { jsx: "automatic" },
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: {
      outDir,
      emptyOutDir: true,
      lib: { entry: path.resolve(root, entry), formats: ["es"], fileName: () => "index.js" },
      rollupOptions: { external: EXTERNALS },
      sourcemap: true,
    },
  });
}

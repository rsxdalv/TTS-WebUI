import path from "path";
import { execSync } from "child_process";
import type { Plugin } from "vite";

/**
 * Lane C of the extension design (documentation/core-rewrite/EXTENSION-MODULES.md):
 * add-on modules are ES modules built with `react`, `react/jsx-runtime`,
 * `react-dom`, `react-router-dom` and `@tts-webui/host` left as imports. The
 * page's import map answers those names with the host's own modules, so an
 * add-on and the app share one React, one router context and one copy of every
 * store.
 *
 * - build: the shared modules are extra entries with fixed names
 *   (out/_host/react.js, ...), and the app's own chunks import them, so there is
 *   one instance. The map points at those files.
 * - dev (`vite`, the launcher's `--dev`): the map points at the source files,
 *   which Vite serves with its usual pre-bundled dependencies, so the identity
 *   is the same here too.
 */

const root = __dirname;

/** The id an add-on records as `build`: the commit of the frontend build, TTS_HOST_BUILD, or "dev". */
export function hostBuildId(): string {
  if (process.env.TTS_HOST_BUILD) return process.env.TTS_HOST_BUILD;
  try {
    return execSync("git rev-parse --short HEAD", { cwd: root, stdio: ["ignore", "pipe", "ignore"] }).toString().trim() || "dev";
  } catch {
    return "dev";
  }
}

const SHARED = {
  react: "src/ext-host/shared/react.gen.ts",
  "react/jsx-runtime": "src/ext-host/shared/react-jsx-runtime.gen.ts",
  "react-dom": "src/ext-host/shared/react-dom.gen.ts",
  "react-router-dom": "src/ext-host/shared/react-router-dom.ts",
  "@tts-webui/host": "src/ext-host/sdk.ts",
} as const;

/** The file name under out/_host/ of each shared module. */
const HOST_FILE: Record<keyof typeof SHARED, string> = {
  react: "react",
  "react/jsx-runtime": "react-jsx-runtime",
  "react-dom": "react-dom",
  "react-router-dom": "react-router-dom",
  "@tts-webui/host": "sdk",
};

export function ttsHostShared(): Plugin {
  let serve = false;
  return {
    name: "tts-host-shared",
    config(_cfg, env) {
      serve = env.command === "serve";
      const define = { __TTS_HOST_BUILD__: JSON.stringify(hostBuildId()) };
      if (serve) return { define };
      const input: Record<string, string> = { main: path.resolve(root, "index.html") };
      for (const [name, file] of Object.entries(SHARED)) {
        input[`_host/${HOST_FILE[name as keyof typeof SHARED]}`] = path.resolve(root, file);
      }
      return {
        define,
        build: {
          rollupOptions: {
            input,
            // A shared module keeps its exports as written: an add-on imports them by name.
            preserveEntrySignatures: "exports-only",
            output: {
              entryFileNames: (chunk) => (chunk.name.startsWith("_host/") ? "[name].js" : "assets/[name]-[hash].js"),
            },
          },
        },
      };
    },
    transformIndexHtml() {
      const imports: Record<string, string> = {};
      for (const [name, file] of Object.entries(SHARED)) {
        imports[name] = serve ? "/" + file : `/_host/${HOST_FILE[name as keyof typeof SHARED]}.js`;
      }
      // The map must come before any module script, so it goes first in <head>.
      return [
        {
          tag: "script",
          attrs: { type: "importmap" },
          children: JSON.stringify({ imports }),
          injectTo: "head-prepend",
        },
      ];
    },
  };
}

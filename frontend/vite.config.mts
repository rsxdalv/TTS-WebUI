import { readFile } from "fs/promises";
import path from "path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { ttsHostShared } from "./vite-host-shared.mjs";
import { dawPeaksSwap } from "./vite-daw-peaks.mjs";

const src = path.resolve(__dirname, "src");

/**
 * The icon components read `{ src, width, height }` from an imported `.svg`
 * file. Vite imports it as the URL string, so the icon components would lose
 * their dimensions. This plugin gives the object, with the width and the
 * height read from the SVG itself.
 */
function svgAsAsset(): Plugin {
  return {
    name: "tts-svg-as-asset",
    enforce: "pre",
    async load(id) {
      // A query means Vite asks for the file itself (for example the `?url`
      // import below). That is Vite's own job, so the plugin steps aside.
      if (id.includes("?")) return null;
      if (!id.endsWith(".svg")) return null;
      const svg = await readFile(id, "utf8");
      const width = /width="([\d.]+)"/.exec(svg)?.[1] ?? "24";
      const height = /height="([\d.]+)"/.exec(svg)?.[1] ?? "24";
      // The file is imported with the `?url` suffix, so Vite serves it as a
      // file and gives back its URL.
      return [
        `import __url from ${JSON.stringify(id + "?url")};`,
        `export default { src: __url, width: ${width}, height: ${height} };`,
      ].join("\n");
    },
  };
}

/** An absolute path with forward slashes, for the alias replacement. */
const absolute = (...parts: string[]) =>
  path.resolve(src, ...parts).split(path.sep).join("/");

export default defineConfig({
  plugins: [svgAsAsset(), react(), tailwindcss(), ttsHostShared(), dawPeaksSwap()],
  // Not pre-bundled, so dawPeaksSwap() can rewrite it in dev too (unit 7 checks this).
  // Its own dependencies are then not found by Vite's scan, so they are named here:
  // served raw, soundfont2 (a UMD file) and the CommonJS ones break the page in dev.
  // worklets and recording stay out of the pre-bundle: the worklets find their
  // processor files with new URL(..., import.meta.url), which in .vite/deps is a 404.
  optimizeDeps: {
    exclude: [
      "@waveform-playlist/browser",
      "@waveform-playlist/recording",
      "@waveform-playlist/worklets",
    ],
    include: [
      "@waveform-playlist/playout",
      "@waveform-playlist/engine",
      "@waveform-playlist/annotations",
      "tone",
      "styled-components",
      "@dnd-kit/react",
      "@dnd-kit/dom",
      "@dnd-kit/abstract",
      "uuid",
    ],
  },
  resolve: {
    alias: [
      // The shared sources import `path`; Vite has no browser build of it.
      { find: /^path$/, replacement: "path-browserify" },
      { find: /^@\//, replacement: absolute("").replace(/\/$/, "") + "/" },
    ],
  },
  server: {
    port: 3002,
    strictPort: true,
    // Listen on the loopback address only, like the Go server does.
    host: "127.0.0.1",
    // `npm run build:static` renames .out-building to out. On Windows a folder
    // the dev server watches cannot be renamed (EPERM), so it stays unwatched.
    watch: { ignored: ["**/out/**", "**/.out-building/**"] },
    proxy: {
      // The API routes belong to the Go server. Start the app with the
      // launcher (the router listens on port 7770), or set VITE_API_PROXY to another
      // address.
      "/api": {
        target: process.env.VITE_API_PROXY || "http://127.0.0.1:7770",
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on("proxyReq", (proxyReq) => {
            // The Go server checks the Origin of a request against its own
            // port (CONTRACTS.md section 5). The browser sends the Origin of
            // the Vite page, so it is rewritten to the target's origin.
            const origin = proxyReq.getHeader("origin");
            if (origin) {
              const target = new URL(
                process.env.VITE_API_PROXY || "http://127.0.0.1:7770"
              );
              proxyReq.setHeader("origin", target.origin);
            }
          });
        },
      },
      // Add-on modules (the manifest and their files) are served by the Go server too.
      "/ext-ui": {
        target: process.env.VITE_API_PROXY || "http://127.0.0.1:7770",
        changeOrigin: true,
      },
      // The pages extensions bring (manifest and their two files) are served by the Go server too.
      "/ext-page": {
        target: process.env.VITE_API_PROXY || "http://127.0.0.1:7770",
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});

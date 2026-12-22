// Screenshot helper for the audio player rollout: opens the built app from the
// snapshot in headless Edge with no server. Static files come from out/, every
// /api call from the caller's mocks. Run scripts with `node <script>.mjs` from
// the repo root.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../../../..");
const require = createRequire(path.join(repo, "frontend/package.json"));
const { chromium } = require("playwright-core");

// SHOT_OUT points at a private build after a fix, so the shared one stays put.
const OUT = path.resolve(process.env.SHOT_OUT || path.join(repo, "temp/audio-rollout/src/frontend/out"));
export const ORIGIN = "http://tts.test";

const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript",
  ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml",
  ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2",
  ".wasm": "application/wasm", ".wav": "audio/wav",
};

/** A speech-like test clip, so the waveform has something to show. */
export function wav(seconds = 6, rate = 22050) {
  const n = Math.floor(seconds * rate);
  const b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const words = Math.max(0, Math.sin(t * 7.3)) * (0.55 + 0.45 * Math.sin(t * 2.1));
    const tone = Math.sin(2 * Math.PI * 180 * t) * 0.6 + Math.sin(2 * Math.PI * 431 * t) * 0.4;
    b.writeInt16LE(Math.round(tone * words * 26000), 44 + i * 2);
  }
  return b;
}

/**
 * open({ api, width, height, dark })
 * api: (url: URL, request) => undefined | { json } | { body, type } | { status }
 * Unmocked /api calls answer 404 and are listed in `misses`.
 */
export async function open({ api = () => undefined, width = 1280, height = 900, dark = false } = {}) {
  const browser = await chromium.launch({
    channel: "msedge",
    args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio"],
  });
  const context = await browser.newContext({
    viewport: { width, height },
    colorScheme: dark ? "dark" : "light",
  });
  const page = await context.newPage();
  const errors = [];
  const misses = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await context.route(`${ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    const mocked = await api(url, route.request());
    if (mocked) {
      if (mocked.json !== undefined) return route.fulfill({ json: mocked.json, status: mocked.status ?? 200 });
      return route.fulfill({ status: mocked.status ?? 200, body: mocked.body ?? "", contentType: mocked.type ?? "text/plain" });
    }
    const file = path.join(OUT, decodeURIComponent(url.pathname));
    if (file.startsWith(OUT) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      return route.fulfill({ path: file, contentType: TYPES[path.extname(file)] });
    }
    if (url.pathname.startsWith("/api/") || path.extname(url.pathname)) {
      misses.push(url.pathname + url.search);
      return route.fulfill({ status: 404, body: "not mocked" });
    }
    return route.fulfill({ path: path.join(OUT, "index.html"), contentType: "text/html" });
  });
  const shot = (name, locator) =>
    (locator ?? page).screenshot({ path: path.join(here, `${name}.png`) });
  return { browser, context, page, errors, misses, shot, go: (p) => page.goto(ORIGIN + p) };
}

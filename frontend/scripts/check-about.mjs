// Checks About library files one at a time: the app's own schema, no link listed twice, and every link answering.
// From frontend/:  npx vite-node scripts/check-about.mjs bark [more family ids]
import fs from "node:fs";
import { parseAbout } from "../src/about/schema";

const ids = process.argv.slice(2).filter((a) => /^[a-z0-9][a-z0-9-]*$/.test(a));
if (!ids.length) {
  console.error("usage: npx vite-node scripts/check-about.mjs <family> [...]");
  process.exit(2);
}

let failed = false;
const fail = (msg) => {
  failed = true;
  console.log(`  FAIL ${msg}`);
};

for (const id of ids) {
  console.log(id);
  let about;
  try {
    const r = parseAbout(JSON.parse(fs.readFileSync(new URL(`../public/about-library/${id}.json`, import.meta.url), "utf8")), id);
    if (!r.ok) {
      fail(r.error);
      continue;
    }
    about = r.about;
  } catch (e) {
    fail(e.message);
    continue;
  }
  const hrefs = about.links.map((l) => l.href);
  for (const h of new Set(hrefs.filter((h, i) => hrefs.indexOf(h) !== i))) fail(`listed twice: ${h}`);
  await Promise.all(
    [...hrefs, ...(about.embed ? [about.embed.src] : [])].map(async (href) => {
      try {
        const res = await fetch(href, { headers: { "user-agent": "about-link-check" }, signal: AbortSignal.timeout(20000) });
        await res.body?.cancel();
        const moved = res.url !== href ? ` -> ${res.url}` : "";
        // Some sites refuse scripts: that is not a dead link, but somebody has to look.
        if ([401, 403, 429].includes(res.status)) console.log(`  LOOK ${res.status} ${href}${moved}`);
        else if (!res.ok) fail(`${res.status} ${href}`);
        else console.log(`  ok   ${href}${moved}`);
      } catch (e) {
        fail(`${e.message} ${href}`);
      }
    })
  );
}
process.exit(failed ? 1 : 0);

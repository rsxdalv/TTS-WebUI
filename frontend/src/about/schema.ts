/**
 * An About page as data: what a model is, where it comes from, where to read more. The same shape is the `about` of a
 * family in data/families.ts (bundled) and the file `<family>.json` of the About library (fetched, see library.ts) or of
 * a third party. Text only: the page draws it as text, never as HTML, and every link is https.
 *
 * File shape (version 1):
 *   { "version": 1, "family": "bark", "tagline": "...", "summary": "...", "facts": ["..."],
 *     "links": [{ "kind": "code", "label": "...", "href": "https://...", "note": "..." }], "caution": "...",
 *     "embed": { "label": "...", "src": "https://<space>.hf.space/" } }
 * Keys the app does not know are ignored, so a newer library file still opens in an older app.
 */

/** What a link is: it decides the section, the icon and the colour. */
export const ABOUT_KINDS = ["demo", "code", "weights", "library", "paper", "article", "voices"] as const;
export type AboutKind = (typeof ABOUT_KINDS)[number];

/** A link on an About page: where to read more about the model. */
export type AboutLink = {
  kind: AboutKind;
  label: string;
  /** https only (the page opens it in a new tab, no referrer). */
  href: string;
  note: string;
};

/** A demo the page can show in a frame, once the user asks for it: a Hugging Face Space of the model's authors. */
export type AboutEmbed = {
  label: string;
  /** `https://<space>.hf.space/…` only: the one site the app frames from a library file. */
  src: string;
};

/** What an About page says (the family's title is the page's title). */
export type AboutBody = {
  /** One line under the title. */
  tagline: string;
  summary: string;
  /** Short facts shown as chips under the title. */
  facts: string[];
  links: AboutLink[];
  /** A warning, when one is due. */
  caution?: string;
  embed?: AboutEmbed;
};

export const ABOUT_VERSION = 1;

/** The limits a file keeps to: a page is a few paragraphs and a list of links, not a document. */
export const ABOUT_LIMITS = { tagline: 200, summary: 2000, fact: 60, facts: 12, label: 120, note: 300, links: 40, caution: 1000, href: 500 };

export type AboutParsed = { ok: true; about: AboutBody } | { ok: false; error: string };

const fail = (error: string): AboutParsed => ({ ok: false, error });

const isText = (v: unknown, max: number): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= max;

const httpsHref = (v: unknown): v is string => {
  if (typeof v !== "string" || v.length > ABOUT_LIMITS.href) return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && !u.username && !u.password;
  } catch {
    return false;
  }
};

const spaceSrc = (v: unknown): v is string => {
  if (!httpsHref(v)) return false;
  const u = new URL(v);
  return !u.port && /^[a-z0-9][a-z0-9-]*\.hf\.space$/.test(u.hostname);
};

/**
 * Checks a parsed JSON value as the About page of `family` and returns it cleaned (only the known keys). A fault
 * names itself in one line; one bad link refuses the whole file, since a half page from a library is a wrong page.
 */
export const parseAbout = (value: unknown, family: string): AboutParsed => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return fail("the file is not an object");
  const v = value as Record<string, unknown>;
  if (v.version !== ABOUT_VERSION) return fail(`version ${String(v.version)} is not supported (this app reads version ${ABOUT_VERSION})`);
  if (v.family !== family) return fail(`the file is about "${String(v.family)}", not "${family}"`);
  if (!isText(v.tagline, ABOUT_LIMITS.tagline)) return fail("tagline is missing or too long");
  if (!isText(v.summary, ABOUT_LIMITS.summary)) return fail("summary is missing or too long");
  if (!Array.isArray(v.facts) || v.facts.length > ABOUT_LIMITS.facts || !v.facts.every((f) => isText(f, ABOUT_LIMITS.fact))) {
    return fail("facts must be a short list of short texts");
  }
  if (!Array.isArray(v.links) || v.links.length > ABOUT_LIMITS.links) return fail("links must be a list");
  const links: AboutLink[] = [];
  for (const [i, raw] of v.links.entries()) {
    const l = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    if (!(ABOUT_KINDS as readonly unknown[]).includes(l.kind)) return fail(`link ${i + 1}: unknown kind ${JSON.stringify(l.kind)}`);
    if (!isText(l.label, ABOUT_LIMITS.label)) return fail(`link ${i + 1}: label is missing or too long`);
    if (!httpsHref(l.href)) return fail(`link ${i + 1}: href must be an https address`);
    if (!isText(l.note, ABOUT_LIMITS.note)) return fail(`link ${i + 1}: note is missing or too long`);
    links.push({ kind: l.kind as AboutKind, label: l.label, href: l.href, note: l.note });
  }
  if (v.caution !== undefined && !isText(v.caution, ABOUT_LIMITS.caution)) return fail("caution is too long");
  let embed: AboutEmbed | undefined;
  if (v.embed !== undefined) {
    const e = (v.embed && typeof v.embed === "object" ? v.embed : {}) as Record<string, unknown>;
    if (!isText(e.label, ABOUT_LIMITS.label)) return fail("embed: label is missing or too long");
    if (!spaceSrc(e.src)) return fail("embed: src must be an https://<space>.hf.space address");
    embed = { label: e.label, src: e.src };
  }
  return {
    ok: true,
    about: {
      tagline: v.tagline,
      summary: v.summary,
      facts: v.facts as string[],
      links,
      ...(v.caution !== undefined ? { caution: v.caution as string } : {}),
      ...(embed ? { embed } : {}),
    },
  };
};

import { describeApproval } from "./describe";
import { prepareExtPage } from "./prepare";
import type { ExtPageEntry } from "./types";

/** What the host answers for an installed page (GET /api/go-data/ext-pages), as Go's ExtPageInfo. */
export type InstalledPage = {
  id: string;
  name?: string;
  pkg?: string;
  dir: string;
  ext: ExtPageEntry["ext"];
  permissions: ExtPageEntry["permissions"];
  has_logic: boolean;
  nav?: { group?: string };
  /** Comes with an installed extension rather than from the installer. */
  bundled?: boolean;
  /** Why the host does not serve it; absent when it does. */
  problem?: string;
};

/** What checking a folder answers (POST /api/go-data/ext-pages/preview), as Go's ExtPagePreview. */
export type PreviewAnswer = {
  ok: boolean;
  problems: string[];
  record?: { id: string; name?: string; pkg?: string; ext: ExtPageEntry["ext"]; permissions: ExtPageEntry["permissions"]; nav?: ExtPageEntry["nav"] };
  page?: unknown;
  has_logic: boolean;
  digest?: string;
};

const entryOf = (r: { id: string; name?: string; pkg?: string; ext: ExtPageEntry["ext"]; permissions: ExtPageEntry["permissions"] }, hasLogic: boolean): ExtPageEntry => ({
  id: r.id,
  name: r.name,
  pkg: r.pkg,
  page: "",
  logic: hasLogic ? "logic.js" : undefined,
  ext: r.ext ?? {},
  permissions: { host: r.permissions?.host ?? [], logic: r.permissions?.logic ?? [] },
});

export const entryFromInstalled = (p: InstalledPage): ExtPageEntry => entryOf(p, p.has_logic);

/** What the user is shown before installing, and whether installing is offered. */
export type Verdict = {
  canInstall: boolean;
  /** Why not, in words. */
  reasons: string[];
  /** What the page will be able to do: the install prompt. Empty when the folder could not be read. */
  lines: string[];
  notes: string[];
  digest?: string;
  title?: string;
};

/**
 * Turns the host's check of a folder into the prompt. The host (Go) checked the files and the record; this checks the
 * page the way the app will when it loads it (the same function), against that record, so a page that would be
 * refused at load is refused here, before anything is written. Install is offered only when both agree.
 */
export function judgePreview(pv: PreviewAnswer): Verdict {
  const reasons = [...pv.problems];
  if (!pv.record) return { canInstall: false, reasons, lines: [], notes: [] };
  const entry = entryOf(pv.record, pv.has_logic);
  let lines = describeApproval(entry);
  let notes: string[] = [];
  let title: string | undefined;
  if (pv.page !== undefined) {
    // the logic's text is not needed to check the page against its record, only that there is some
    const prepared = prepareExtPage(entry, pv.page, pv.has_logic ? "" : undefined);
    if (prepared.ok) {
      lines = describeApproval(entry, prepared.page);
      notes = prepared.notes;
      title = prepared.page.title;
    } else {
      reasons.push(...prepared.reasons);
    }
  }
  return { canInstall: pv.ok && reasons.length === 0 && !!pv.digest, reasons, lines, notes, digest: pv.digest, title };
}

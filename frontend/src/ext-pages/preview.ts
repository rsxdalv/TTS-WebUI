import type { Page } from "../schema-ui/contract";
import { entryFromInstalled, type PreviewAnswer } from "./manage";
import { prepareExtPage } from "./prepare";
import type { ExtPageEntry } from "./types";

/**
 * The record a checked folder would be installed with, and its page when it passes the app's check: what the install
 * prompt lists the permissions of (the same pair judgePreview words). null when the folder has no readable record.
 */
export function previewSubject(pv: PreviewAnswer): { entry: ExtPageEntry; page?: Page } | null {
  if (!pv.record) return null;
  const entry = entryFromInstalled({ ...pv.record, dir: "", has_logic: pv.has_logic });
  if (pv.page === undefined) return { entry };
  const prepared = prepareExtPage(entry, pv.page, pv.has_logic ? "" : undefined);
  return { entry, page: prepared.ok ? prepared.page : undefined };
}

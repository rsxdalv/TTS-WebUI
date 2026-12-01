import { version as packageVersion } from "../../../../package.json";
import { getNotices, putNotice } from "../noticeApi";
import { noticesSettled, registeredNotices, registerNotice } from "../registry";
import { ChangelogBody } from "./ChangelogBody";
import { changelogId, entryFor, olderEntries, setupComesFirst } from "./changelogLogic";
import { CHANGELOG } from "./entries";

/**
 * The running version is the "version" of frontend/package.json, built into the
 * page. The page and the app are one build, so it names what is running. A
 * version without an entry in CHANGELOG announces nothing.
 */
export const APP_VERSION: string | undefined = typeof packageVersion === "string" ? packageVersion : undefined;

/**
 * Registers the notice for the running version. It waits for the stored state:
 * on a first start (the setup splash is still to come) the changelog is marked
 * as read without being shown (and not registered), and a stored state that cannot be read shows
 * nothing rather than the same release notes at every visit.
 */
export const registerChangelog = async (version = APP_VERSION): Promise<void> => {
  const entry = entryFor(version, CHANGELOG);
  if (!version || !entry) return;
  const id = changelogId(version);
  let stored;
  try {
    stored = await getNotices();
  } catch {
    return;
  }
  // The setup splash decides after its own fetch (holdNotices): wait for that before looking for it.
  await noticesSettled();
  // Registered even when it was seen: the host skips it, and reopenNotice(id) can show it again.
  if (!stored[id] && setupComesFirst(stored, registeredNotices())) {
    putNotice(id, "dismissed").catch((e) => console.warn(`notice ${id} was not stored`, e));
    return;
  }
  const older = olderEntries(version, CHANGELOG);
  registerNotice({
    id,
    kind: "changelog",
    priority: 10,
    once: true,
    title: `What's new in ${version}`,
    description: entry.title,
    render: ({ dismiss }) => <ChangelogBody entry={entry} older={older} onClose={dismiss} />,
  });
};

void registerChangelog();

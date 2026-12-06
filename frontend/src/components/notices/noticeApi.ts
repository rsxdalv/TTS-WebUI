import { goGetJson, goSendJson } from "../../functions/goData";

/** What is stored for a notice that a person has finished with ("later" is never stored). */
export type NoticeState = "dismissed" | "done";

export type StoredNotices = Record<string, { state: NoticeState; at: string }>;

type Answer = { notices: StoredNotices };

/** The notices that were dismissed or done, from config.json["notices"] (core_notices.go). */
export const getNotices = async (signal?: AbortSignal): Promise<StoredNotices> =>
  (await goGetJson<Answer>("/api/go-data/notices", signal)).notices;

/** Remember a notice as finished. Answers with all stored notices. This computer only. */
export const putNotice = async (id: string, state: NoticeState): Promise<StoredNotices> =>
  (await goSendJson<Answer>("PUT", `/api/go-data/notices/${encodeURIComponent(id)}`, { state })).notices;

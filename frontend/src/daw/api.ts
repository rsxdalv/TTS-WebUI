// Unit 8 (API client) owns this file.
// Talks to core/react_ui_backend/daw.go. Plain fetch; errors become DawApiError.
//
//   GET    /api/daw/projects                      -> { projects: ProjectSummary[] }
//   GET    /api/daw/projects/{id}                 -> ProjectDoc
//   PUT    /api/daw/projects/{id}   (JSON)        -> SaveProjectResponse
//   DELETE /api/daw/projects/{id}                 -> { deleted: true }
//   POST   /api/daw/projects/{id}/audio (file)    -> UploadedAudio
//   GET    /api/daw/projects/{id}/audio/{ref}     -> the file (Range supported)
//   POST   /api/daw/export (file + meta)          -> ExportResponse
import type {
  DawApiErrorBody, ExportMeta, ExportResponse, ProjectDoc, ProjectSummary, SaveProjectResponse, UploadedAudio,
} from "./types";

export class DawApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "DawApiError";
  }
}

const BASE = "/api/daw";
// Same marker the other upload calls send (components/FileInput.tsx).
const MARKER = { "x-requested-with": "tts-webui" };

/** A fresh project id that passes ^[a-z0-9][a-z0-9-]{0,63}$. */
export function newProjectId(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const rand = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  // Date.now() in base 36 is lower-case letters and digits, 8 characters until the year 2059.
  return `p${Date.now().toString(36)}-${rand}`;
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, init);
  } catch (e) {
    throw new DawApiError(0, e instanceof Error ? e.message : "network error");
  }
  if (res.ok) return res;
  let message = `${res.status} ${res.statusText}`.trim();
  try {
    const body = (await res.json()) as Partial<DawApiErrorBody>;
    if (typeof body?.error === "string" && body.error) message = body.error;
  } catch {
    // not JSON: keep the status line
  }
  throw new DawApiError(res.status, message);
}

const enc = encodeURIComponent;

export async function listProjects(): Promise<ProjectSummary[]> {
  const res = await request("/projects");
  const body = (await res.json()) as { projects?: ProjectSummary[] };
  return body.projects ?? [];
}

export async function getProject(id: string): Promise<ProjectDoc> {
  const res = await request(`/projects/${enc(id)}`);
  return (await res.json()) as ProjectDoc;
}

export async function saveProject(doc: ProjectDoc): Promise<SaveProjectResponse> {
  const res = await request(`/projects/${enc(doc.id)}`, {
    method: "PUT",
    headers: { ...MARKER, "Content-Type": "application/json" },
    body: JSON.stringify(doc),
  });
  return (await res.json()) as SaveProjectResponse;
}

export async function deleteProject(id: string): Promise<void> {
  await request(`/projects/${enc(id)}`, { method: "DELETE", headers: MARKER });
}

/** multipart POST of one audio file; keeps the filename for display. */
export async function uploadAudio(projectId: string, file: Blob, filename: string): Promise<UploadedAudio> {
  const data = new FormData();
  data.set("file", file, filename);
  const res = await request(`/projects/${enc(projectId)}/audio`, { method: "POST", headers: MARKER, body: data });
  return (await res.json()) as UploadedAudio;
}

/** URL of a stored audio file (GET, Range supported); what the arrangement's clips use as `src`. */
export function audioUrl(projectId: string, audioRef: string): string {
  return `${BASE}/projects/${enc(projectId)}/audio/${enc(audioRef)}`;
}

/** The inverse of audioUrl; null for any other URL. */
export function audioRefFromUrl(url: string): { projectId: string; audioRef: string } | null {
  let path = url;
  // Accept an absolute URL (the arrangement may resolve its sources) as well as the path.
  if (/^[a-z][a-z0-9+.-]*:/i.test(url)) {
    try {
      path = new URL(url).pathname;
    } catch {
      return null;
    }
  } else {
    path = url.split(/[?#]/, 1)[0];
  }
  const m = /^\/api\/daw\/projects\/([^/]+)\/audio\/([^/]+)$/.exec(path);
  if (!m) return null;
  try {
    return { projectId: decodeURIComponent(m[1]), audioRef: decodeURIComponent(m[2]) };
  } catch {
    return null;
  }
}

/** POST /api/daw/export: the WAV and its meta, into History. */
export async function exportToHistory(wav: Blob, meta: ExportMeta): Promise<ExportResponse> {
  const data = new FormData();
  data.set("file", wav, "mix.wav");
  data.set("meta", JSON.stringify(meta));
  const res = await request("/export", { method: "POST", headers: MARKER, body: data });
  return (await res.json()) as ExportResponse;
}

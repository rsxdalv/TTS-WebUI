// Unit 8 (API client) owns this file. STUB from wave 0: the exported names and signatures are the contract.
// Talks to core/react_ui_backend/daw.go (routes in the comment there). Plain fetch; errors become DawApiError.
import type {
  ExportMeta, ExportResponse, ProjectDoc, ProjectSummary, SaveProjectResponse, UploadedAudio,
} from "./types";

export class DawApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** A fresh project id that passes ^[a-z0-9][a-z0-9-]{0,63}$. */
export function newProjectId(): string { throw new Error("DAW unit 8: not implemented"); }
export function listProjects(): Promise<ProjectSummary[]> { throw new Error("DAW unit 8: not implemented"); }
export function getProject(id: string): Promise<ProjectDoc> { throw new Error("DAW unit 8: not implemented"); }
export function saveProject(doc: ProjectDoc): Promise<SaveProjectResponse> { throw new Error("DAW unit 8: not implemented"); }
export function deleteProject(id: string): Promise<void> { throw new Error("DAW unit 8: not implemented"); }
/** multipart POST of one audio file; keeps the filename for display. */
export function uploadAudio(projectId: string, file: Blob, filename: string): Promise<UploadedAudio> { throw new Error("DAW unit 8: not implemented"); }
/** URL of a stored audio file (GET, Range supported); what the arrangement's clips use as `src`. */
export function audioUrl(projectId: string, audioRef: string): string { throw new Error("DAW unit 8: not implemented"); }
/** The inverse of audioUrl; null for any other URL. */
export function audioRefFromUrl(url: string): { projectId: string; audioRef: string } | null { throw new Error("DAW unit 8: not implemented"); }
/** POST /api/daw/export: the WAV and its meta, into History. */
export function exportToHistory(wav: Blob, meta: ExportMeta): Promise<ExportResponse> { throw new Error("DAW unit 8: not implemented"); }

package react_ui_backend

// The DAW routes (unit 4 of the DAW build). STUB from wave 0: the patterns,
// tiers and answers below are the contract; the handler answers 501 until unit 4
// fills it in, using core/internal/daw/{projects,media,history}.
//
//	GET    /api/daw/projects                      -> {"projects":[{id,name,updatedAt,tracks,duration}]}
//	GET    /api/daw/projects/{id}                 -> the project document (404 when none)
//	PUT    /api/daw/projects/{id}   JSON document -> {"id","updatedAt"}        LocalOnly
//	DELETE /api/daw/projects/{id}                 -> {"deleted":true}          LocalOnly
//	POST   /api/daw/projects/{id}/audio  multipart "file"
//	                                              -> {"audioRef","name","size"} LocalOnly
//	GET    /api/daw/projects/{id}/audio/{ref}     -> the audio file, Range supported
//	POST   /api/daw/export  multipart "file" (the WAV) and "meta" (JSON
//	       {"name","projectId","duration","sampleRate"})
//	                                              -> {"dir"}                   LocalOnly
//
// Errors are {"error": "..."} with 400 (bad name or document), 404, 413 (over
// the limits in core/internal/daw) or 415. Bodies and names are checked by the
// packages; this file only carries the request to them and sets no path from
// the browser's text.

import "net/http"

func init() {
	RegisterClaim(Claim{
		Switch: "daw",
		Patterns: []string{
			"GET /api/daw/projects",
			"GET /api/daw/projects/{id}",
			"PUT /api/daw/projects/{id}",
			"DELETE /api/daw/projects/{id}",
			"POST /api/daw/projects/{id}/audio",
			"GET /api/daw/projects/{id}/audio/{ref}",
			"POST /api/daw/export",
		},
		LocalOnly: []string{
			"PUT /api/daw/projects/{id}",
			"DELETE /api/daw/projects/{id}",
			"POST /api/daw/projects/{id}/audio",
			"POST /api/daw/export",
		},
		Handler: newDaw,
	})
}

func newDaw(deps Deps) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		writeAPIError(w, http.StatusNotImplemented, "the DAW routes are not built yet")
	})
}

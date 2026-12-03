package launcher

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"net/http"
	"sync"
)

// launcherInfoPath is the control API route the React UI asks (through
// /api/go-data/launcher) for where this launcher listens, so it can link to the
// launcher's Extensions page.
const launcherInfoPath = "/api/launcher/info"

// launcherPorts maps an install folder to the port its launcher listens on.
var launcherPorts sync.Map // string -> int

// launcherInfo is the answer of launcherInfoPath.
type launcherInfo struct {
	// LauncherPort is where the Extensions page is, 0 when not known.
	LauncherPort int `json:"launcherPort,omitempty"`
}

// launcherInfoHandler answers GET launcherInfoPath on the app's control API with
// {launcherPort}. Without the token in X-TTS-Core-Token it is a 403.
func launcherInfoHandler(token, root string) http.Handler {
	want := sha256.Sum256([]byte(token))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got := sha256.Sum256([]byte(r.Header.Get("X-TTS-Core-Token")))
		if subtle.ConstantTimeCompare(got[:], want[:]) != 1 {
			http.Error(w, `{"error":"forbidden"}`, http.StatusForbidden)
			return
		}
		if r.Method != http.MethodGet {
			http.Error(w, `{"error":"method not allowed"}`, http.StatusMethodNotAllowed)
			return
		}
		var out launcherInfo
		if v, ok := launcherPorts.Load(root); ok {
			out.LauncherPort, _ = v.(int)
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		_ = json.NewEncoder(w).Encode(out)
	})
}

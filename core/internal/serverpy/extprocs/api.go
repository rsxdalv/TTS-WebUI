package extprocs

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net"
	"net/http"
	"strconv"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/httpjson"
)

const (
	// TokenHeader carries the shared secret.
	TokenHeader = "X-TTS-Core-Token"
	apiPrefix   = "/api/extensions"
)

// Handler returns the control API. Mount it at both "/api/extensions" and
// "/api/extensions/" on the launcher's mux. The calls, with a [StartRequest], a
// [StartResult] or a list of [Status] as JSON:
//
//	GET  /api/extensions                                     -> [Status, ...]
//	POST /api/extensions/{pkg}/start  StartRequest or empty  -> StartResult
//	POST /api/extensions/{pkg}/stop   ?variant=              -> {"stopped": true}
//	GET  /api/extensions/{pkg}/logs   ?tail=N&variant=       -> {"lines": [...]}
//
// Only loopback callers that send Options.Token in X-TTS-Core-Token are served;
// anyone else, and every caller when no token is configured, gets 403. A POST
// must be application/json (415) and a start body is limited to 1 MiB. A bad
// package name, variant or body is 400; stop and logs of a process that was never
// started are 404; other start failures, the cap included, are 500.
//
// react_ui_backend calls this API. The Python client in
// tts_webui/core_bridge/extensions.py is used only by its tests.
func (m *Manager) Handler() http.Handler { return http.HandlerFunc(m.serve) }

func (m *Manager) authorized(r *http.Request) (int, string) {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	if ip := net.ParseIP(host); ip == nil || !ip.IsLoopback() {
		return http.StatusForbidden, "loopback only"
	}
	if m.opts.Token == "" {
		return http.StatusForbidden, "token not configured"
	}
	got := sha256.Sum256([]byte(r.Header.Get(TokenHeader)))
	want := sha256.Sum256([]byte(m.opts.Token))
	if subtle.ConstantTimeCompare(got[:], want[:]) != 1 {
		return http.StatusForbidden, "bad token"
	}
	return 0, ""
}

func (m *Manager) serve(w http.ResponseWriter, r *http.Request) {
	if code, msg := m.authorized(r); code != 0 {
		httpjson.Error(w, code, msg)
		return
	}
	p := r.URL.Path
	if p != apiPrefix && !strings.HasPrefix(p, apiPrefix+"/") {
		httpjson.Error(w, http.StatusNotFound, "not found")
		return
	}
	rest := strings.Trim(strings.TrimPrefix(p, apiPrefix), "/")
	var pkg, action string
	if rest != "" {
		parts := strings.Split(rest, "/")
		if len(parts) != 2 {
			httpjson.Error(w, http.StatusNotFound, "not found")
			return
		}
		pkg, action = parts[0], parts[1]
	}
	want := http.MethodPost
	switch action {
	case "", "logs":
		want = http.MethodGet
	case "start", "stop":
	default:
		httpjson.Error(w, http.StatusNotFound, "not found")
		return
	}
	if r.Method != want {
		w.Header().Set("Allow", want)
		httpjson.Error(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	if want == http.MethodPost {
		mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
		if err != nil || mt != "application/json" {
			httpjson.Error(w, http.StatusUnsupportedMediaType, "Content-Type must be application/json")
			return
		}
	}
	if action != "" {
		if err := ValidatePackage(pkg); err != nil {
			httpjson.Error(w, http.StatusBadRequest, err.Error())
			return
		}
	}
	// logs and stop name the variant in the query; start has it in its body.
	variant := r.URL.Query().Get("variant")
	if err := ValidateVariant(variant); err != nil {
		httpjson.Error(w, http.StatusBadRequest, err.Error())
		return
	}

	switch action {
	case "":
		httpjson.Write(w, http.StatusOK, m.List())
	case "logs":
		lines, err := m.LinesVariant(pkg, variant)
		if err != nil {
			httpjson.Error(w, http.StatusNotFound, err.Error())
			return
		}
		if n, err := strconv.Atoi(r.URL.Query().Get("tail")); err == nil && n >= 0 && n < len(lines) {
			lines = lines[len(lines)-n:]
		}
		httpjson.Write(w, http.StatusOK, map[string]any{"lines": lines})
	case "start":
		var req StartRequest
		body := http.MaxBytesReader(w, r.Body, 1<<20)
		if err := json.NewDecoder(body).Decode(&req); err != nil && !errors.Is(err, io.EOF) {
			httpjson.Error(w, http.StatusBadRequest, "bad JSON body: "+err.Error())
			return
		}
		res, err := m.Start(r.Context(), pkg, req)
		if err != nil {
			code := http.StatusInternalServerError
			if errors.Is(err, ErrInvalidPackage) || errors.Is(err, ErrInvalidVariant) {
				code = http.StatusBadRequest
			}
			httpjson.Error(w, code, err.Error())
			return
		}
		httpjson.Write(w, http.StatusOK, res)
	case "stop":
		if err := m.StopVariant(pkg, variant); err != nil {
			code := http.StatusInternalServerError
			if errors.Is(err, ErrNotFound) {
				code = http.StatusNotFound
			}
			httpjson.Error(w, code, err.Error())
			return
		}
		httpjson.Write(w, http.StatusOK, map[string]bool{"stopped": true})
	}
}

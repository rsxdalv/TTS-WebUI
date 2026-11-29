package react_ui_backend

// Settings > Generated files: how the files an engine's Gradio app generates reach
// the page (config.json["proxy"].file_mode). The engines are still Gradio apps;
// the Gradio host, and with it share, show_api, show_error, debug, quiet and
// max_threads, is gone.
//
// Who may reach the app over the network is not here: it follows server_name and
// proxy.allowed_hosts, which are Server settings (see launcher/proxy_config.go).
//
// Writes are refused unless the page is opened on this computer.

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
)

func init() {
	RegisterClaim(Claim{
		Switch:   "core-generated-files",
		Patterns: []string{"GET /api/go-data/generated-files", "PUT /api/go-data/generated-files"},
		Handler:  func(d Deps) http.Handler { return newGeneratedFiles(d.Core, d.Files) },
	})
}

const proxySection = "proxy"

type generatedFilesView struct {
	// FileMode is what config.json says ("" is the default); FileModeEffective is
	// what is in force; FileModeLocked: TTS_GO_FILE_MODE is set and wins. It
	// applies at once.
	FileMode          string `json:"file_mode"`
	FileModeEffective string `json:"file_mode_effective"`
	FileModeLocked    bool   `json:"file_mode_locked"`
}

type generatedFilesPut struct {
	FileMode *string `json:"file_mode"`
}

func generatedFilesViewOf(proxy map[string]json.RawMessage, files *fileModeSetting) generatedFilesView {
	v := generatedFilesView{
		FileMode:       storedFileMode(proxy),
		FileModeLocked: files.EnvLocked(),
	}
	v.FileModeEffective = files.effectiveFor(v.FileMode)
	return v
}

// storedFileMode is the valid file_mode of the proxy section, "" when absent or invalid.
func storedFileMode(proxy map[string]json.RawMessage) string {
	v := strOf(proxy, "file_mode")
	if m, err := parseFileMode(v); err == nil && strings.TrimSpace(v) != "" {
		return m
	}
	return ""
}

// loadNamed reads one section of the config document ({} when absent).
func loadNamed(core *Core, r *http.Request, name string) (map[string]json.RawMessage, error) {
	var doc map[string]json.RawMessage
	if err := core.getJSON(r.Context(), "/api/config", &doc); err != nil {
		return nil, err
	}
	section := map[string]json.RawMessage{}
	if raw, ok := doc[name]; ok {
		_ = json.Unmarshal(raw, &section)
		if section == nil {
			section = map[string]json.RawMessage{}
		}
	}
	return section, nil
}

var errCoreRefused = errors.New("the core refused the settings")

func replaceNamed(core *Core, r *http.Request, name string, section map[string]json.RawMessage) error {
	payload, _ := json.Marshal(map[string]any{"namespace": name, "values": section})
	resp, err := core.do(r.Context(), http.MethodPost, "/api/config/replace-section", bytes.NewReader(payload), "application/json")
	if err != nil {
		return err
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return errCoreRefused
	}
	return nil
}

func newGeneratedFiles(core *Core, files *fileModeSetting) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			proxy, err := loadNamed(core, r, proxySection)
			if err != nil {
				coreError(w, err)
				return
			}
			writeJSONStatus(w, http.StatusOK, generatedFilesViewOf(proxy, files))
			return
		}
		if !loopbackHost(r.Host) {
			writeAPIError(w, http.StatusForbidden, "these settings can only be changed on this computer, not over the network")
			return
		}
		if !requireJSON(w, r) {
			return
		}
		body, ok := readBody(w, r)
		if !ok {
			return
		}
		var in generatedFilesPut
		dec := json.NewDecoder(bytes.NewReader(body))
		dec.DisallowUnknownFields()
		if err := dec.Decode(&in); err != nil || dec.More() {
			writeAPIError(w, http.StatusBadRequest, "body must be one JSON object with known fields")
			return
		}
		fileMode := ""
		if in.FileMode != nil && strings.TrimSpace(*in.FileMode) != "" {
			m, err := parseFileMode(*in.FileMode)
			if err != nil {
				writeAPIError(w, http.StatusBadRequest, "file_mode must be disk, proxy, router or empty (the default)")
				return
			}
			fileMode = m
		}
		proxy, err := loadNamed(core, r, proxySection)
		if err != nil {
			coreError(w, err)
			return
		}
		if in.FileMode != nil {
			if fileMode == "" {
				delete(proxy, "file_mode") // back to the default
			} else {
				b, _ := json.Marshal(fileMode)
				proxy["file_mode"] = b
			}
			if err := replaceNamed(core, r, proxySection, proxy); err != nil {
				coreError(w, err)
				return
			}
		}
		writeJSONStatus(w, http.StatusOK, generatedFilesViewOf(proxy, files))
	})
}

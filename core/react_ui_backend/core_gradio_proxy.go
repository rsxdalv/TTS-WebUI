package react_ui_backend

// Settings > Gradio proxy: the options of the public port's front door that the
// user can change, and the Gradio-only options of config.json that the Server
// settings page leaves out.
//
//   - Network access: config.json["proxy"] = {lan, allowed_hosts}. The launcher
//     reads it when the app starts (an environment variable wins, see
//     launcher/proxy_config.go), so a change applies after a restart.
//   - Gradio options: share, show_api, show_error, debug, quiet and max_threads
//     of config.json["gradio_interface_options"], merged into the section.
//
// Writes are refused unless the page is opened on this computer: the network
// switch must never be flipped by a request that came over the network.

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/switches"
)

func init() {
	RegisterClaim(Claim{
		Switch:   "core-gradio-proxy",
		Patterns: []string{"GET /api/go-data/gradio-proxy", "PUT /api/go-data/gradio-proxy"},
		Handler:  func(d Deps) http.Handler { return newGradioProxy(d.Core, gradioPrefix(d.GradioBackend), d.Files) },
	})
}

const proxySection = "proxy"

// What Gradio does when config.json does not say (config.json's own defaults).
const (
	defShowAPI       = true
	defQuiet         = true
	defMaxThreads    = 40
	maxThreadsTop    = 1000
	maxAllowedHostsN = 32
)

type gradioProxyView struct {
	LAN          bool     `json:"lan"`
	AllowedHosts []string `json:"allowed_hosts"`
	// EnvLocked: TTS_GO_PROXY_LISTEN is set in the launcher's environment, which
	// wins over the two fields above. They are shown but have no effect.
	EnvLocked    bool   `json:"env_locked"`
	GradioPrefix string `json:"gradio_prefix"`

	Share      bool `json:"share"`
	ShowAPI    bool `json:"show_api"`
	ShowError  bool `json:"show_error"`
	Debug      bool `json:"debug"`
	Quiet      bool `json:"quiet"`
	MaxThreads int  `json:"max_threads"`

	// FileMode is what config.json says ("" is the default); FileModeEffective is
	// what is in force; FileModeLocked: TTS_GO_FILE_MODE is set and wins. Unlike
	// the options above, it applies at once.
	FileMode          string `json:"file_mode"`
	FileModeEffective string `json:"file_mode_effective"`
	FileModeLocked    bool   `json:"file_mode_locked"`
}

type gradioProxyPut struct {
	FileMode     *string   `json:"file_mode"`
	LAN          *bool     `json:"lan"`
	AllowedHosts *[]string `json:"allowed_hosts"`
	Share        *bool     `json:"share"`
	ShowAPI      *bool     `json:"show_api"`
	ShowError    *bool     `json:"show_error"`
	Debug        *bool     `json:"debug"`
	Quiet        *bool     `json:"quiet"`
	MaxThreads   *int      `json:"max_threads"`
}

func boolOr(m map[string]json.RawMessage, k string, def bool) bool {
	var b bool
	if json.Unmarshal(m[k], &b) == nil {
		return b
	}
	return def
}

func gradioProxyViewOf(opts, proxy map[string]json.RawMessage, prefix string, files *fileModeSetting) gradioProxyView {
	v := gradioProxyView{
		FileMode:       storedFileMode(proxy),
		FileModeLocked: files.EnvLocked(),
		LAN:            boolOr(proxy, "lan", false),
		AllowedHosts:   []string{},
		GradioPrefix:   prefix,
		Share:          boolOr(opts, "share", false),
		ShowAPI:        boolOr(opts, "show_api", defShowAPI),
		ShowError:      boolOr(opts, "show_error", false),
		Debug:          boolOr(opts, "debug", false),
		Quiet:          boolOr(opts, "quiet", defQuiet),
		MaxThreads:     defMaxThreads,
	}
	var hosts []string
	if json.Unmarshal(proxy["allowed_hosts"], &hosts) == nil && hosts != nil {
		v.AllowedHosts = hosts
	}
	var n int
	if json.Unmarshal(opts["max_threads"], &n) == nil && n > 0 {
		v.MaxThreads = n
	}
	_, v.EnvLocked = os.LookupEnv(switches.EnvProxyListen)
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

func newGradioProxy(core *Core, prefix string, files *fileModeSetting) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			opts, err := loadNamed(core, r, settingsSection)
			if err != nil {
				coreError(w, err)
				return
			}
			proxy, err := loadNamed(core, r, proxySection)
			if err != nil {
				coreError(w, err)
				return
			}
			writeJSONStatus(w, http.StatusOK, gradioProxyViewOf(opts, proxy, prefix, files))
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
		var in gradioProxyPut
		dec := json.NewDecoder(bytes.NewReader(body))
		dec.DisallowUnknownFields()
		if err := dec.Decode(&in); err != nil || dec.More() {
			writeAPIError(w, http.StatusBadRequest, "body must be one JSON object with known fields")
			return
		}
		if in.MaxThreads != nil && (*in.MaxThreads < 1 || *in.MaxThreads > maxThreadsTop) {
			writeAPIError(w, http.StatusBadRequest, "max_threads must be between 1 and 1000")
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
		var hosts []string
		if in.AllowedHosts != nil {
			if len(*in.AllowedHosts) > maxAllowedHostsN {
				writeAPIError(w, http.StatusBadRequest, "too many allowed hosts")
				return
			}
			seen := map[string]bool{}
			for _, raw := range *in.AllowedHosts {
				h, ok := switches.ParseHost(raw)
				if !ok || strings.ContainsAny(raw, "\x00\r\n") {
					writeAPIError(w, http.StatusBadRequest, "allowed_hosts: a host name or IP address without a port: "+strings.TrimSpace(raw))
					return
				}
				if !seen[h] {
					seen[h] = true
					hosts = append(hosts, h)
				}
			}
			if hosts == nil {
				hosts = []string{}
			}
		}

		opts, err := loadNamed(core, r, settingsSection)
		if err != nil {
			coreError(w, err)
			return
		}
		proxy, err := loadNamed(core, r, proxySection)
		if err != nil {
			coreError(w, err)
			return
		}
		set := func(m map[string]json.RawMessage, k string, v any) {
			b, _ := json.Marshal(v)
			m[k] = b
		}
		optsChanged, proxyChanged := false, false
		for k, v := range map[string]*bool{"share": in.Share, "show_api": in.ShowAPI, "show_error": in.ShowError, "debug": in.Debug, "quiet": in.Quiet} {
			if v != nil {
				set(opts, k, *v)
				optsChanged = true
			}
		}
		if in.MaxThreads != nil {
			set(opts, "max_threads", *in.MaxThreads)
			optsChanged = true
		}
		if in.LAN != nil {
			set(proxy, "lan", *in.LAN)
			proxyChanged = true
		}
		if in.AllowedHosts != nil {
			set(proxy, "allowed_hosts", hosts)
			proxyChanged = true
		}
		if in.FileMode != nil {
			if fileMode == "" {
				delete(proxy, "file_mode") // back to the default
			} else {
				set(proxy, "file_mode", fileMode)
			}
			proxyChanged = true
		}
		if optsChanged {
			if err := replaceNamed(core, r, settingsSection, opts); err != nil {
				coreError(w, err)
				return
			}
		}
		if proxyChanged {
			if err := replaceNamed(core, r, proxySection, proxy); err != nil {
				coreError(w, err)
				return
			}
		}
		writeJSONStatus(w, http.StatusOK, gradioProxyViewOf(opts, proxy, prefix, files))
	})
}

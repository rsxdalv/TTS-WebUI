package react_ui_backend

// Server settings page (the Go-core part of the gradio_settings tab): the
// options of config.json["gradio_interface_options"] that the Go core reads
// (server_name, server_port, auth, ssl_*). The Gradio-only options of the old
// tab (inline, share, show_api, ...) are not offered; they stay in the file
// untouched, because a save merges into the section and replaces it whole.
//
// Secrets never leave Go: GET says whether a password is set and returns the
// user names only; PUT keeps what it is not given.

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/url"
	"os"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/switches"
)

func init() {
	RegisterClaim(Claim{
		Switch:     "core-settings",
		Patterns:   []string{"GET /api/go-data/server-settings", "PUT /api/go-data/server-settings"},
		Privileged: []string{"PUT /api/go-data/server-settings"},
		Handler:    func(d Deps) http.Handler { return newServerSettings(d.Core) },
	})
}

const settingsSection = "gradio_interface_options"

type settingsView struct {
	ServerName        string   `json:"server_name"`
	ServerPort        *int     `json:"server_port"`
	SSLKeyfile        string   `json:"ssl_keyfile"`
	SSLCertfile       string   `json:"ssl_certfile"`
	SSLVerify         *bool    `json:"ssl_verify"`
	AuthUsers         []string `json:"auth_users"`
	SSLKeyfilePassSet bool     `json:"ssl_keyfile_password_set"`
	// AllowedHosts are the extra host names the front door accepts when the app
	// listens on the network (config.json proxy.allowed_hosts).
	AllowedHosts []string `json:"allowed_hosts"`
	// The control port (config.json proxy.control_port, control_loopback_only and
	// block_privileged_on_main): the listener of the privileged actions. They take
	// effect when the launcher is started again. There is always a control port:
	// it is where the launcher is.
	ControlPort           int  `json:"control_port"`
	ControlLoopbackOnly   bool `json:"control_loopback_only"`
	BlockPrivilegedOnMain bool `json:"block_privileged_on_main"`
	// BlockAddOnsOnControl (proxy.block_add_ons_on_control, on by default): the
	// control port does not serve add-on modules.
	BlockAddOnsOnControl bool `json:"block_add_ons_on_control"`
	// EnvLocked: TTS_GO_PROXY_LISTEN is set in the launcher's environment. It
	// decides whether the app listens on the network and which hosts are
	// accepted, whatever server_name and allowed_hosts say.
	EnvLocked bool `json:"env_locked"`
}

// gradioPrefix is the path of the Gradio backend URL without its slashes:
// "http://127.0.0.1:7770/<pkg>/" gives "/<pkg>", the root gives "".
func gradioPrefix(backend string) string {
	u, err := url.Parse(strings.TrimSpace(backend))
	if err != nil {
		return ""
	}
	p := strings.TrimRight(u.Path, "/")
	if p == "" || !strings.HasPrefix(p, "/") {
		return ""
	}
	return p
}

func strOf(m map[string]json.RawMessage, k string) string {
	var s string
	_ = json.Unmarshal(m[k], &s)
	return s
}

// authUsers lists the user names of the three forms the config accepts:
// "user:password", ["user","password"] and [["user","password"], ...].
func authUsers(raw json.RawMessage) []string {
	var s string
	if json.Unmarshal(raw, &s) == nil {
		if s == "" {
			return nil
		}
		return []string{strings.SplitN(s, ":", 2)[0]}
	}
	var flat []string
	if json.Unmarshal(raw, &flat) == nil {
		if len(flat) == 0 {
			return nil
		}
		return []string{flat[0]}
	}
	var nested [][]string
	if json.Unmarshal(raw, &nested) == nil {
		var out []string
		for _, p := range nested {
			if len(p) > 0 {
				out = append(out, p[0])
			}
		}
		return out
	}
	return nil
}

func viewOf(section, proxy map[string]json.RawMessage) settingsView {
	v := settingsView{
		ServerName:  strOf(section, "server_name"),
		SSLKeyfile:  strOf(section, "ssl_keyfile"),
		SSLCertfile: strOf(section, "ssl_certfile"),
		AuthUsers:   authUsers(section["auth"]),
	}
	var p int
	if json.Unmarshal(section["server_port"], &p) == nil {
		v.ServerPort = &p
	}
	var b bool
	if json.Unmarshal(section["ssl_verify"], &b) == nil {
		v.SSLVerify = &b
	}
	v.SSLKeyfilePassSet = strOf(section, "ssl_keyfile_password") != ""
	if v.AuthUsers == nil {
		v.AuthUsers = []string{}
	}
	v.AllowedHosts = []string{}
	var hosts []string
	if json.Unmarshal(proxy["allowed_hosts"], &hosts) == nil && hosts != nil {
		v.AllowedHosts = hosts
	}
	v.ControlPort, v.ControlLoopbackOnly, v.BlockPrivilegedOnMain, v.BlockAddOnsOnControl = DefaultControlPort, true, true, true
	var n int
	if json.Unmarshal(proxy["control_port"], &n) == nil && n >= 1 && n <= 65535 {
		v.ControlPort = n
	}
	var flag bool
	if json.Unmarshal(proxy["control_loopback_only"], &flag) == nil {
		v.ControlLoopbackOnly = flag
	}
	if json.Unmarshal(proxy["block_privileged_on_main"], &flag) == nil {
		v.BlockPrivilegedOnMain = flag
	}
	if json.Unmarshal(proxy["block_add_ons_on_control"], &flag) == nil {
		v.BlockAddOnsOnControl = flag
	}
	_, v.EnvLocked = os.LookupEnv(switches.EnvProxyListen)
	return v
}

const maxAllowedHostsN = 32

// cleanHosts normalises a list of allowed host names (no duplicates). The
// message is empty when the list is fine.
func cleanHosts(raw []string) ([]string, string) {
	if len(raw) > maxAllowedHostsN {
		return nil, "too many allowed hosts"
	}
	hosts := []string{}
	seen := map[string]bool{}
	for _, r := range raw {
		h, ok := switches.ParseHost(r)
		if !ok || strings.ContainsAny(r, "\x00\r\n") {
			return nil, "allowed_hosts: a host name or IP address without a port: " + strings.TrimSpace(r)
		}
		if !seen[h] {
			seen[h] = true
			hosts = append(hosts, h)
		}
	}
	return hosts, ""
}

// loadSection reads the section from the config document.
func loadSection(core *Core, r *http.Request) (map[string]json.RawMessage, error) {
	var doc map[string]json.RawMessage
	if err := core.getJSON(r.Context(), "/api/config", &doc); err != nil {
		return nil, err
	}
	section := map[string]json.RawMessage{}
	if raw, ok := doc[settingsSection]; ok {
		_ = json.Unmarshal(raw, &section)
		if section == nil {
			section = map[string]json.RawMessage{}
		}
	}
	return section, nil
}

// settingsPut is the body of PUT; a field that is absent stays as it is.
// auth and ssl_keyfile_password: null removes, a value sets.
type settingsPut struct {
	ServerName     *string         `json:"server_name"`
	ServerPort     *int            `json:"server_port"`
	SSLKeyfile     *string         `json:"ssl_keyfile"`
	SSLCertfile    *string         `json:"ssl_certfile"`
	SSLVerify      *bool           `json:"ssl_verify"`
	Auth           json.RawMessage `json:"auth"`
	SSLKeyfilePass json.RawMessage `json:"ssl_keyfile_password"`
	AllowedHosts   *[]string       `json:"allowed_hosts"`

	ControlPort           *int  `json:"control_port"`
	ControlLoopbackOnly   *bool `json:"control_loopback_only"`
	BlockPrivilegedOnMain *bool `json:"block_privileged_on_main"`
	BlockAddOnsOnControl  *bool `json:"block_add_ons_on_control"`
}

func badText(s string) bool {
	return len(s) > 1024 || strings.ContainsAny(s, "\x00\r\n")
}

func newServerSettings(core *Core) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			section, err := loadSection(core, r)
			if err != nil {
				coreError(w, err)
				return
			}
			proxy, err := loadNamed(core, r, proxySection)
			if err != nil {
				coreError(w, err)
				return
			}
			writeJSONStatus(w, http.StatusOK, viewOf(section, proxy))
			return
		}
		// server_name decides whether the app listens on the network, and auth and
		// ssl_* guard it: none of it is changed by a request that came over the network.
		if !requireJSON(w, r) {
			return
		}
		body, ok := readBody(w, r)
		if !ok {
			return
		}
		var in settingsPut
		dec := json.NewDecoder(bytes.NewReader(body))
		dec.DisallowUnknownFields()
		if err := dec.Decode(&in); err != nil || dec.More() {
			writeAPIError(w, http.StatusBadRequest, "body must be one JSON object with known fields")
			return
		}
		for _, s := range []*string{in.ServerName, in.SSLKeyfile, in.SSLCertfile} {
			if s != nil && badText(*s) {
				writeAPIError(w, http.StatusBadRequest, "text values must be short single lines")
				return
			}
		}
		if in.ServerPort != nil && (*in.ServerPort < 1 || *in.ServerPort > 65535) {
			writeAPIError(w, http.StatusBadRequest, "server_port must be between 1 and 65535")
			return
		}
		if in.ControlPort != nil && (*in.ControlPort < 1 || *in.ControlPort > 65535) {
			writeAPIError(w, http.StatusBadRequest, "control_port must be between 1 and 65535")
			return
		}
		var hosts []string
		if in.AllowedHosts != nil {
			var msg string
			if hosts, msg = cleanHosts(*in.AllowedHosts); msg != "" {
				writeAPIError(w, http.StatusBadRequest, msg)
				return
			}
		}
		section, err := loadSection(core, r)
		if err != nil {
			coreError(w, err)
			return
		}
		set := func(k string, v any) {
			b, _ := json.Marshal(v)
			section[k] = b
		}
		if in.ServerName != nil {
			set("server_name", *in.ServerName)
		}
		if in.ServerPort != nil {
			set("server_port", *in.ServerPort)
		}
		if in.SSLKeyfile != nil {
			set("ssl_keyfile", *in.SSLKeyfile)
		}
		if in.SSLCertfile != nil {
			set("ssl_certfile", *in.SSLCertfile)
		}
		if in.SSLVerify != nil {
			set("ssl_verify", *in.SSLVerify)
		}
		if in.SSLKeyfilePass != nil {
			if string(in.SSLKeyfilePass) == "null" {
				delete(section, "ssl_keyfile_password")
			} else {
				var p string
				if json.Unmarshal(in.SSLKeyfilePass, &p) != nil || badText(p) {
					writeAPIError(w, http.StatusBadRequest, "ssl_keyfile_password must be a short string or null")
					return
				}
				set("ssl_keyfile_password", p)
			}
		}
		if in.Auth != nil {
			// Nothing checks a login any more (it was Gradio's): only a stored one can be removed.
			if string(in.Auth) != "null" {
				writeAPIError(w, http.StatusBadRequest, "there is no login: auth can only be null, to remove an old one")
				return
			}
			delete(section, "auth")
		}
		proxy, err := loadNamed(core, r, proxySection)
		if err != nil {
			coreError(w, err)
			return
		}
		// The control port is not the normal port: one port, one listener.
		if in.ControlPort != nil {
			normal := 7770
			var np int
			if json.Unmarshal(section["server_port"], &np) == nil && np > 0 {
				normal = np
			}
			if *in.ControlPort == normal {
				writeAPIError(w, http.StatusBadRequest, "the control port must differ from the server port")
				return
			}
		}
		if in.AllowedHosts == nil || in.ServerName != nil || in.ServerPort != nil || in.SSLKeyfile != nil ||
			in.SSLCertfile != nil || in.SSLVerify != nil || in.SSLKeyfilePass != nil || in.Auth != nil {
			if err := replaceNamed(core, r, settingsSection, section); err != nil {
				coreError(w, err)
				return
			}
		}
		proxyChanged := in.AllowedHosts != nil || in.ControlPort != nil || in.ControlLoopbackOnly != nil || in.BlockPrivilegedOnMain != nil || in.BlockAddOnsOnControl != nil
		if in.AllowedHosts != nil {
			b, _ := json.Marshal(hosts)
			proxy["allowed_hosts"] = b
		}
		if in.ControlPort != nil {
			b, _ := json.Marshal(*in.ControlPort)
			proxy["control_port"] = b
		}
		if in.ControlLoopbackOnly != nil {
			b, _ := json.Marshal(*in.ControlLoopbackOnly)
			proxy["control_loopback_only"] = b
		}
		if in.BlockPrivilegedOnMain != nil {
			b, _ := json.Marshal(*in.BlockPrivilegedOnMain)
			proxy["block_privileged_on_main"] = b
		}
		if in.BlockAddOnsOnControl != nil {
			b, _ := json.Marshal(*in.BlockAddOnsOnControl)
			proxy["block_add_ons_on_control"] = b
		}
		if proxyChanged {
			if err := replaceNamed(core, r, proxySection, proxy); err != nil {
				coreError(w, err)
				return
			}
		}
		writeJSONStatus(w, http.StatusOK, viewOf(section, proxy))
	})
}

package launcher

import (
	"encoding/json"
	"log/slog"
	"os"
	"path/filepath"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/switches"
)

// proxyConfig is what config.json says about who may reach the app: the address
// it listens on (gradio_interface_options.server_name, a Server settings choice)
// and the extra host names the front door accepts (proxy.allowed_hosts).
type proxyConfig struct {
	ServerName   string
	AllowedHosts []string
}

func readProxyConfig(rootDir string) proxyConfig {
	b, err := os.ReadFile(filepath.Join(rootDir, "config.json"))
	if err != nil {
		return proxyConfig{}
	}
	var doc struct {
		Options struct {
			ServerName string `json:"server_name"`
		} `json:"gradio_interface_options"`
		Proxy struct {
			AllowedHosts []string `json:"allowed_hosts"`
		} `json:"proxy"`
	}
	if json.Unmarshal(b, &doc) != nil {
		return proxyConfig{}
	}
	return proxyConfig{ServerName: doc.Options.ServerName, AllowedHosts: doc.Proxy.AllowedHosts}
}

// lan: the app is set to listen on something other than this computer.
func (c proxyConfig) lan() bool {
	return !loopbackOrEmpty(strings.ToLower(strings.TrimSpace(c.ServerName)))
}

// applyProxyConfig adds LAN mode to the switches read from the environment when
// config.json asks for it: a server_name that is not this computer (the "Everyone
// on my network" choice of Server settings, or a specific address) turns it on,
// with proxy.allowed_hosts as the extra hosts. TTS_GO_PROXY_LISTEN, when it is
// set at all (even empty), wins and config.json is ignored: a deployment that
// pins the mode in its environment is not changed by a page. A host that does not
// parse is skipped with a warning; it never turns LAN mode on by itself.
func applyProxyConfig(sw switches.Set, rootDir string, lookup func(string) (string, bool)) switches.Set {
	if _, set := lookup(switches.EnvProxyListen); set {
		return sw
	}
	pc := readProxyConfig(rootDir)
	if !pc.lan() {
		return sw
	}
	sw.ProxyLAN = true
	for _, raw := range pc.AllowedHosts {
		host, ok := switches.ParseHost(raw)
		if !ok {
			slog.Warn("config.json proxy.allowed_hosts: ignoring an invalid host", "host", raw)
			continue
		}
		sw.ProxyAllowedHosts = append(sw.ProxyAllowedHosts, host)
	}
	return sw
}

// proxyLANOn reports whether the front door listens on the network, from the
// environment or config.json. A switch that does not parse counts as off: the app
// start reports that error and starts nothing.
func proxyLANOn(rootDir string) bool {
	sw, err := switches.FromEnv()
	if err != nil {
		return false
	}
	return applyProxyConfig(sw, rootDir, os.LookupEnv).ProxyLAN
}

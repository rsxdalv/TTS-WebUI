package launcher

import (
	"encoding/json"
	"log/slog"
	"os"
	"path/filepath"

	"github.com/rsxdalv/TTS-WebUI/core/internal/switches"
)

// proxyConfig is config.json["proxy"], which Settings > Gradio proxy writes.
type proxyConfig struct {
	LAN          bool     `json:"lan"`
	AllowedHosts []string `json:"allowed_hosts"`
}

func readProxyConfig(rootDir string) proxyConfig {
	b, err := os.ReadFile(filepath.Join(rootDir, "config.json"))
	if err != nil {
		return proxyConfig{}
	}
	var doc struct {
		Proxy proxyConfig `json:"proxy"`
	}
	if json.Unmarshal(b, &doc) != nil {
		return proxyConfig{}
	}
	return doc.Proxy
}

// applyProxyConfig adds the stored network option to the switches read from the
// environment. TTS_GO_PROXY_LISTEN, when it is set at all (even empty), wins and
// the stored option is ignored: a deployment that pins the mode in its
// environment is not changed by a page. A host that does not parse is skipped
// with a warning; it never turns LAN mode on by itself.
func applyProxyConfig(sw switches.Set, rootDir string, lookup func(string) (string, bool)) switches.Set {
	if _, set := lookup(switches.EnvProxyListen); set {
		return sw
	}
	pc := readProxyConfig(rootDir)
	if !pc.LAN {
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
// environment or the stored option. A switch that does not parse counts as off:
// the app start reports that error and starts nothing.
func proxyLANOn(rootDir string) bool {
	sw, err := switches.FromEnv()
	if err != nil {
		return false
	}
	return applyProxyConfig(sw, rootDir, os.LookupEnv).ProxyLAN
}

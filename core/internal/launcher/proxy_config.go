package launcher

import (
	"encoding/json"
	"log/slog"
	"os"
	"path/filepath"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/supervise"
	"github.com/rsxdalv/TTS-WebUI/core/internal/switches"
	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend"
)

// proxyConfig is what config.json says about who may reach the app: the address
// it listens on (gradio_interface_options.server_name, a Server settings choice)
// and the extra host names the front door accepts (proxy.allowed_hosts).
type proxyConfig struct {
	ServerName   string
	AllowedHosts []string
	// The control port (proxy.control_port, proxy.control_loopback_only,
	// proxy.block_privileged_on_main): the listener of the privileged actions.
	ControlPort         int
	ControlLoopbackOnly bool
	BlockOnMain         bool
	// BlockAddOns (proxy.block_add_ons_on_control, on by default): the control port
	// does not serve add-on modules, whose scripts would run next to the installer.
	BlockAddOns bool
}

// defaultProxyConfig is what a config.json without those keys means: a control
// port on this computer only, and the normal port blocks the privileged routes.
func defaultProxyConfig() proxyConfig {
	return proxyConfig{ControlPort: react_ui_backend.DefaultControlPort, ControlLoopbackOnly: true, BlockOnMain: true, BlockAddOns: true}
}

func readProxyConfig(rootDir string) proxyConfig {
	b, err := os.ReadFile(filepath.Join(rootDir, "config.json"))
	if err != nil {
		return defaultProxyConfig()
	}
	var doc struct {
		Options struct {
			ServerName string `json:"server_name"`
		} `json:"gradio_interface_options"`
		Proxy struct {
			AllowedHosts        []string `json:"allowed_hosts"`
			ControlPort         *int     `json:"control_port"`
			ControlLoopbackOnly *bool    `json:"control_loopback_only"`
			BlockOnMain         *bool    `json:"block_privileged_on_main"`
			BlockAddOns         *bool    `json:"block_add_ons_on_control"`
		} `json:"proxy"`
	}
	if json.Unmarshal(b, &doc) != nil {
		return defaultProxyConfig()
	}
	pc := defaultProxyConfig()
	pc.ServerName, pc.AllowedHosts = doc.Options.ServerName, doc.Proxy.AllowedHosts
	if p := doc.Proxy.ControlPort; p != nil && *p >= 1 && *p <= 65535 {
		pc.ControlPort = *p
	}
	if v := doc.Proxy.ControlLoopbackOnly; v != nil {
		pc.ControlLoopbackOnly = *v
	}
	if v := doc.Proxy.BlockOnMain; v != nil {
		pc.BlockOnMain = *v
	}
	if v := doc.Proxy.BlockAddOns; v != nil {
		pc.BlockAddOns = *v
	}
	return pc
}

// ControlPort is the port of the control listener from config.json
// (proxy.control_port; 7999 when it does not say or says something that is not a
// port). The launcher listens here from the moment it starts.
func ControlPort(rootDir string) int { return readProxyConfig(rootDir).ControlPort }

// controlPlan fills the plan with what the normal port needs to know about the
// control port (launchedOn: the port the launcher was told to listen on, 0 for
// the configured one). A control port equal to the public port cannot be (one port,
// one listener): the normal port then blocks nothing and the launcher's start
// fails on the port in use.
func controlPlan(plan *supervise.Plan, rootDir string, publicPort, launchedOn int) {
	pc := readProxyConfig(rootDir)
	if launchedOn != 0 {
		pc.ControlPort = launchedOn // the launcher was started with --port
	}
	if pc.ControlPort == publicPort {
		slog.Warn("config.json proxy.control_port is the public port; the normal port blocks nothing", "port", publicPort)
		return
	}
	plan.ControlPort = pc.ControlPort
	plan.BlockPrivilegedOnMain = pc.BlockOnMain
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

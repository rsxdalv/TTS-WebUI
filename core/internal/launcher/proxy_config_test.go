package launcher

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/switches"
)

func writeConfig(t *testing.T, body string) string {
	t.Helper()
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "config.json"), []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
	return dir
}

func noEnv(string) (string, bool) { return "", false }

func envWith(v string) func(string) (string, bool) {
	return func(k string) (string, bool) {
		if k == switches.EnvProxyListen {
			return v, true
		}
		return "", false
	}
}

// A server_name that is not this computer turns LAN mode on, with proxy.allowed_hosts.
func TestApplyProxyConfigFollowsServerName(t *testing.T) {
	for _, name := range []string{"0.0.0.0", "192.168.1.5", "::", "my-pc.local"} {
		dir := writeConfig(t, `{"gradio_interface_options":{"server_name":"`+name+`"},"proxy":{"allowed_hosts":["My-PC.local","192.168.1.5","bad host","[fe80:0::1]"]}}`)
		sw := applyProxyConfig(switches.Set{}, dir, noEnv)
		if !sw.ProxyLAN {
			t.Errorf("server_name %q did not turn LAN mode on", name)
		}
		if want := []string{"my-pc.local", "192.168.1.5", "fe80::1"}; !reflect.DeepEqual(sw.ProxyAllowedHosts, want) {
			t.Errorf("%q: hosts %v, want %v", name, sw.ProxyAllowedHosts, want)
		}
	}
}

// The environment wins as soon as it says anything, even an empty value.
func TestApplyProxyConfigEnvironmentWins(t *testing.T) {
	dir := writeConfig(t, `{"gradio_interface_options":{"server_name":"0.0.0.0"},"proxy":{"allowed_hosts":["a.local"]}}`)
	for _, v := range []string{"", "loopback", "lan"} {
		if got := applyProxyConfig(switches.Set{}, dir, envWith(v)); got.ProxyLAN || len(got.ProxyAllowedHosts) != 0 {
			t.Errorf("%s=%q did not win: %+v", switches.EnvProxyListen, v, got)
		}
	}
}

func TestApplyProxyConfigOffForThisComputer(t *testing.T) {
	for name, dir := range map[string]string{
		"no file":            t.TempDir(),
		"no section":         writeConfig(t, `{"extensions":{}}`),
		"loopback":           writeConfig(t, `{"gradio_interface_options":{"server_name":"127.0.0.1"},"proxy":{"allowed_hosts":["a.local"]}}`),
		"localhost":          writeConfig(t, `{"gradio_interface_options":{"server_name":" LocalHost "}}`),
		"empty name":         writeConfig(t, `{"gradio_interface_options":{"server_name":""}}`),
		"ipv6 loopback":      writeConfig(t, `{"gradio_interface_options":{"server_name":"::1"}}`),
		"broken json":        writeConfig(t, `{"gradio_interface_options":`),
		"wrong type":         writeConfig(t, `{"gradio_interface_options":{"server_name":7}}`),
		"hosts without name": writeConfig(t, `{"proxy":{"allowed_hosts":["a.local"]}}`),
		"old lan flag":       writeConfig(t, `{"proxy":{"lan":true,"allowed_hosts":["a.local"]}}`),
	} {
		if sw := applyProxyConfig(switches.Set{}, dir, noEnv); sw.ProxyLAN || len(sw.ProxyAllowedHosts) != 0 {
			t.Errorf("%s: LAN mode came on: %+v", name, sw)
		}
	}
}

func TestLoopbackOrEmpty(t *testing.T) {
	for host, want := range map[string]bool{"": true, "127.0.0.1": true, "localhost": true, "::1": true, "0.0.0.0": false, "192.168.1.5": false, "my-pc": false} {
		if got := loopbackOrEmpty(host); got != want {
			t.Errorf("%q: %v", host, got)
		}
	}
}

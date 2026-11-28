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

func TestApplyProxyConfig(t *testing.T) {
	dir := writeConfig(t, `{"proxy":{"lan":true,"allowed_hosts":["My-PC.local","192.168.1.5","bad host","[fe80:0::1]"]}}`)

	sw := applyProxyConfig(switches.Set{}, dir, noEnv)
	if !sw.ProxyLAN {
		t.Fatal("the stored option did not turn LAN mode on")
	}
	if want := []string{"my-pc.local", "192.168.1.5", "fe80::1"}; !reflect.DeepEqual(sw.ProxyAllowedHosts, want) {
		t.Errorf("hosts: %v, want %v", sw.ProxyAllowedHosts, want)
	}

	// The environment wins as soon as it says anything, even an empty value.
	for _, v := range []string{"", "loopback", "lan"} {
		env := func(k string) (string, bool) {
			if k == switches.EnvProxyListen {
				return v, true
			}
			return "", false
		}
		in := switches.Set{}
		if got := applyProxyConfig(in, dir, env); got.ProxyLAN || len(got.ProxyAllowedHosts) != 0 {
			t.Errorf("%s=%q did not win: %+v", switches.EnvProxyListen, v, got)
		}
	}
}

func TestApplyProxyConfigOffByDefault(t *testing.T) {
	for name, dir := range map[string]string{
		"no file":       t.TempDir(),
		"no section":    writeConfig(t, `{"gradio_interface_options":{}}`),
		"lan false":     writeConfig(t, `{"proxy":{"lan":false,"allowed_hosts":["a.local"]}}`),
		"broken json":   writeConfig(t, `{"proxy":`),
		"wrong types":   writeConfig(t, `{"proxy":{"lan":"yes"}}`),
		"hosts only":    writeConfig(t, `{"proxy":{"allowed_hosts":["a.local"]}}`),
		"section is []": writeConfig(t, `{"proxy":[]}`),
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

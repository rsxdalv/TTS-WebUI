package launcher

import "testing"

// The control port does not load add-on modules unless config.json says so.
func TestBlockAddOnsOnControlDefaultsOn(t *testing.T) {
	for name, dir := range map[string]string{
		"no file":    t.TempDir(),
		"empty":      writeConfig(t, `{}`),
		"unrelated":  writeConfig(t, `{"proxy":{"control_port":8123}}`),
		"not a bool": writeConfig(t, `{"proxy":{"block_add_ons_on_control":"no"}}`),
	} {
		if !readProxyConfig(dir).BlockAddOns {
			t.Errorf("%s: add-ons are allowed on the control port by default", name)
		}
	}
}

func TestBlockAddOnsOnControlFromConfig(t *testing.T) {
	if readProxyConfig(writeConfig(t, `{"proxy":{"block_add_ons_on_control":false}}`)).BlockAddOns {
		t.Error("block_add_ons_on_control false should allow add-ons on the control port")
	}
	if !readProxyConfig(writeConfig(t, `{"proxy":{"block_add_ons_on_control":true}}`)).BlockAddOns {
		t.Error("block_add_ons_on_control true should block")
	}
}

package launcher

import (
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/supervise"
)

// With nothing said, the control port is 7999, on this computer only, and the
// normal port blocks the privileged routes.
func TestControlPortDefaults(t *testing.T) {
	for name, dir := range map[string]string{
		"no file":   t.TempDir(),
		"empty":     writeConfig(t, `{}`),
		"unrelated": writeConfig(t, `{"proxy":{"allowed_hosts":["a.test"]}}`),
	} {
		var plan supervise.Plan
		controlPlan(&plan, dir, 7770, 0)
		if plan.ControlPort != 7999 || !plan.BlockPrivilegedOnMain || ControlPort(dir) != 7999 || !readProxyConfig(dir).ControlLoopbackOnly {
			t.Errorf("%s: %+v", name, plan)
		}
	}
}

func TestControlPortFromConfig(t *testing.T) {
	dir := writeConfig(t, `{"proxy":{"control_port":8123,"control_loopback_only":false,"block_privileged_on_main":false}}`)
	var plan supervise.Plan
	controlPlan(&plan, dir, 7770, 0)
	if plan.ControlPort != 8123 || plan.BlockPrivilegedOnMain || ControlPort(dir) != 8123 || readProxyConfig(dir).ControlLoopbackOnly {
		t.Errorf("%+v", plan)
	}
	// There is always a control port (it is where the launcher is): 0 and values
	// that are not a port mean the default.
	for _, bad := range []string{`0`, `99999`, `-1`} {
		if got := ControlPort(writeConfig(t, `{"proxy":{"control_port":`+bad+`}}`)); got != 7999 {
			t.Errorf("control_port %s: %d", bad, got)
		}
	}
	// The public port is not a control port: the normal port blocks nothing.
	plan = supervise.Plan{}
	controlPlan(&plan, writeConfig(t, `{"proxy":{"control_port":7770}}`), 7770, 0)
	if plan.ControlPort != 0 || plan.BlockPrivilegedOnMain {
		t.Errorf("same port: %+v", plan)
	}
}

// --port wins over config.json: the launcher listens there, so that is the control port.
func TestControlPortFromTheFlag(t *testing.T) {
	var plan supervise.Plan
	controlPlan(&plan, writeConfig(t, `{"proxy":{"control_port":8123}}`), 7770, 9001)
	if plan.ControlPort != 9001 {
		t.Errorf("%+v", plan)
	}
}

//go:build windows

package vramsrc

import (
	"context"
	"os"
	"testing"
)

func TestInstancePID(t *testing.T) {
	for name, want := range map[string]int{
		"pid_18948_luid_0x00000000_0x0000dd0b_phys_0": 18948,
		"pid_4_luid_0x00000000_0x0000dd0b_phys_1":     4,
	} {
		if got, ok := instancePID(name); !ok || got != want {
			t.Errorf("%s: got %d %v, want %d", name, got, ok, want)
		}
	}
	for _, bad := range []string{"", "pid_", "pid_x_luid", "luid_0x1_phys_0"} {
		if _, ok := instancePID(bad); ok {
			t.Errorf("%q is not an instance name", bad)
		}
	}
}

func TestParentMapSeesThisProcess(t *testing.T) {
	m, err := parentMap()
	if err != nil {
		t.Fatal(err)
	}
	if m[os.Getpid()] != os.Getppid() {
		t.Fatalf("parent of %d is %d, want %d", os.Getpid(), m[os.Getpid()], os.Getppid())
	}
}

// The counter exists on a Windows 10 1709+ machine with a WDDM GPU; elsewhere
// (a CI runner without a GPU) the call may fail, which is a state and not a bug.
func TestProcessVRAMReadsTheCounter(t *testing.T) {
	m, err := processVRAM(context.Background(), nil)
	if err != nil {
		t.Skipf("no GPU Process Memory counter here: %v", err)
	}
	for pid, mb := range m {
		if pid <= 0 || mb < 0 {
			t.Fatalf("bad entry %d: %v MB", pid, mb)
		}
	}
	t.Logf("%d processes hold dedicated video memory", len(m))
}

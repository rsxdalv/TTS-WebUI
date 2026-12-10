package react_ui_backend

import (
	"os"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/testlisten"
)

// No test of this package listens on the network (see package testlisten).
func TestMain(m *testing.M) {
	listenNetwork = testlisten.Loopback
	os.Exit(m.Run())
}

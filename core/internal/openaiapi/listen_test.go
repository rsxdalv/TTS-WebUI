package openaiapi

import (
	"os"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/testlisten"
)

// No test of this package listens on the network (see package testlisten).
func TestMain(m *testing.M) {
	listen = testlisten.Loopback
	os.Exit(m.Run())
}

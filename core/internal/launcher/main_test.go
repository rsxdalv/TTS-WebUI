package launcher

import (
	"os"
	"strconv"
	"testing"
)

// childExitEnv makes a copy of the test binary (TestSwapPendingBinaryReplacesAndRuns)
// exit with that code at once. Running no tests instead would print "no tests to
// run" into the output go test reads, and label the package with it.
const childExitEnv = "TTS_TEST_CHILD_EXIT"

// The app supervisor fetches the extension catalog when it starts; tests must
// not go to the network for it.
func TestMain(m *testing.M) {
	if code, err := strconv.Atoi(os.Getenv(childExitEnv)); err == nil {
		os.Exit(code)
	}
	os.Setenv("TTS_WEBUI_NO_CATALOG_FETCH", "1")
	os.Exit(m.Run())
}

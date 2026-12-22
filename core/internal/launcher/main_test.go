package launcher

import (
	"os"
	"testing"
)

// The app supervisor fetches the extension catalog when it starts; tests must
// not go to the network for it.
func TestMain(m *testing.M) {
	os.Setenv("TTS_WEBUI_NO_CATALOG_FETCH", "1")
	os.Exit(m.Run())
}

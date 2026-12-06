package launcher

import (
	"strings"
)

// The processes the launcher starts tell vramsrc who they are, so the GPU
// status can say whose memory is whose. The extensions and audio.cpp register
// where they are created (serverpy.go).

// extensionShortName is the last part of a package name, the page's fallback
// when it has no catalog name: "tts_webui_extension.kokoro" is "kokoro".
func extensionShortName(pkg string) string {
	if i := strings.LastIndex(pkg, "."); i >= 0 {
		return pkg[i+1:]
	}
	return pkg
}

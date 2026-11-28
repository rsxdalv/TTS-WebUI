package launcher

import (
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/supervise"
	"github.com/rsxdalv/TTS-WebUI/core/internal/vramsrc"
)

// The processes the launcher starts tell vramsrc who they are, so the GPU
// status can say whose memory is whose. The extensions and audio.cpp register
// where they are created (serverpy.go); the Gradio host is the supervisor's.

// extensionShortName is the last part of a package name, the page's fallback
// when it has no catalog name: "tts_webui_extension.kokoro" is "kokoro".
func extensionShortName(pkg string) string {
	if i := strings.LastIndex(pkg, "."); i >= 0 {
		return pkg[i+1:]
	}
	return pkg
}

// registerGradioVRAM lists the Gradio host (a Python process, with whatever
// runs it below it) while it is running.
func registerGradioVRAM(sup *supervise.Supervisor) {
	vramsrc.Set("gradio", func() []vramsrc.Source {
		for _, st := range sup.Statuses() {
			if st.Name == supervise.NameGradio && st.Running && st.PID > 0 {
				return []vramsrc.Source{{Package: "gradio", Name: "Gradio host", Platform: "PyTorch", PID: st.PID}}
			}
		}
		return nil
	})
}

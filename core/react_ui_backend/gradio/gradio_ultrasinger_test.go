package gradio

import (
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend/jsjson"
)

func TestUltrasingerAnswerIsTheEnvelopeItsPageReads(t *testing.T) {
	audio := obj("url", "/api/gradio-file-proxy/a.wav")
	zip := obj("url", `/api/gradio-file-proxy/gradio_api/file=C:\tmp\Artist - Title.zip`)
	got, err := ultrasingerAnswer(obj("data", []any{audio, obj("text", "Artist - Title"), "outputs/x", zip, "UltraStar song folder: outputs/x"}))
	if err != nil {
		t.Fatal(err)
	}
	history := optProp(got, "history")
	if optProp(history, "audio") != any(audio) || optProp(history, "folder_root") != "outputs/x" {
		t.Errorf("history = %v", history)
	}
	state := optProp(got, "state")
	if want := "/api/gradio-file-proxy/gradio_api/file=C:%5Ctmp%5CArtist%20-%20Title.zip"; optProp(state, "files_url") != want {
		t.Errorf("files_url = %v, want %v", optProp(state, "files_url"), want)
	}
	if optProp(state, "summary") != "UltraStar song folder: outputs/x" {
		t.Errorf("summary = %v", optProp(state, "summary"))
	}
}

func TestUltrasingerRefusesAMissingSongBeforeItCallsTheEngine(t *testing.T) {
	for _, params := range []*jsjson.Object{obj(), obj("audio", nil)} {
		_, err := ultrasingerGenerate(nil, params)
		if _, ok := err.(errReject); !ok {
			t.Errorf("params %v: error = %v, want errReject", params, err)
		}
	}
}

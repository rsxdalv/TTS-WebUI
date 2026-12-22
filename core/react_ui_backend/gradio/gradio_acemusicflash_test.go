package gradio

import (
	"strings"
	"testing"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend/jsjson"
)

func TestAceMusicFlashMetadataTextBecomesAnObject(t *testing.T) {
	got := aceMusicFlashMetadata(`{"seed": 7, "caption": "jazz"}`)
	o, ok := got.(*jsjson.Object)
	if !ok || o.Get("seed") != float64(7) || o.Get("caption") != "jazz" {
		t.Fatalf("parsed metadata: %#v", got)
	}
	// text that is not JSON, and a value that is not text, stay as they came
	if got := aceMusicFlashMetadata("not json"); got != "not json" {
		t.Fatalf("plain text changed: %#v", got)
	}
	if got := aceMusicFlashMetadata(nil); got != nil {
		t.Fatalf("nil changed: %#v", got)
	}
}

func TestAceMusicFlashGoesToTheEngineWithItsInputsInOrder(t *testing.T) {
	enginePollWas := enginePoll
	enginePoll = 5 * time.Millisecond
	defer func() { enginePoll = enginePollWas }()

	const pkg = "tts_webui_extension.ace_music_flash"
	es := newEngineSetup(t, pkg, []string{"ready"}, true)
	// /ace_music_flash_generate is dependency 6 of the stub: the audio file and the metadata as JSON text.
	es.engine.script[6] = []string{es.engine.completed(
		`[{"url":"` + es.engine.srv.URL + `/gradio_api/file=song.flac"},"{\"seed\": 7, \"duration\": 30}"]`)}
	body := `{"caption":"warm jazz","lyrics":"[Verse]\nla","audio_duration":30,"seed":7,"abc":false,"bpm":0,` +
		`"keyscale":"","timesignature":0,"audio_format":"flac"}`
	status, out, _ := post(t, es.front+"/api/gradio/ace_music_flash_generate", "application/json", body)
	if status != 200 || !strings.Contains(out, `"audio"`) || !strings.Contains(out, `"metadata":{"seed":7,"duration":30}`) {
		t.Fatalf("status %d body %s", status, out)
	}
	// The engine's inputs, in order; use_random_seed is said as false because the page settles the seed itself.
	want := `{"data":["warm jazz","[Verse]\nla",30,7,false,false,0,"",0,"flac"],`
	if join := es.engine.lastJoin(); !strings.HasPrefix(join, want) {
		t.Fatalf("engine join %s; want prefix %s", join, want)
	}
	if got := es.called(); len(got) == 0 || got[0] != "POST /api/engines/"+pkg+"/open" {
		t.Fatalf("the engine was not opened first: %v", got)
	}
}

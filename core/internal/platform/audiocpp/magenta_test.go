package audiocpp

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"os"
	"strings"
	"testing"
)

// fakeAccompany answers POST /v1/tasks/run for a magenta_realtime_3 model as audio.cpp's
// docs/models/magenta_realtime_3.md describes it (the family is in no release, so this is the
// documented behaviour and the real server run recorded in the pull request, not a release's):
//
//   - request.audio_base64 is the track and sets the length; a duration_sec with it is refused
//     (HTTP 400, as the server does), without a track duration_sec is the length (10 s by default);
//   - request.text is the style, optional; request.voice_ref is a style clip, optional;
//   - the answer is 48 kHz stereo, as long as the run, plus 0.5 s when a style clip arrived and
//     0.25 s when a style text did, so a test sees which of them reached the server.
func fakeAccompany(w http.ResponseWriter, raw []byte) {
	var req struct {
		Request struct {
			Text        string `json:"text"`
			AudioBase64 string `json:"audio_base64"`
			VoiceRef    struct {
				Type, Data string
			} `json:"voice_ref"`
			Options map[string]any `json:"options"`
		} `json:"request"`
	}
	bad := func(format string, a ...any) {
		w.WriteHeader(http.StatusBadRequest)
		fmt.Fprintf(w, `{"error":{"message":%q}}`, fmt.Sprintf(format, a...))
	}
	if err := json.Unmarshal(raw, &req); err != nil {
		bad("fake: bad JSON")
		return
	}
	secs, hasDuration := 10.0, false
	if d, ok := req.Request.Options["duration_sec"].(float64); ok {
		secs, hasDuration = d, true
	}
	if req.Request.AudioBase64 != "" {
		b, err := base64.StdEncoding.DecodeString(req.Request.AudioBase64)
		if err != nil {
			bad("fake: audio_base64")
			return
		}
		in, err := readPCM16(b)
		if err != nil {
			bad("fake: %v", err)
			return
		}
		if hasDuration {
			bad("fake: duration_sec cannot accompany audio_input")
			return
		}
		secs = float64(in.frames()) / float64(in.Rate)
	}
	if req.Request.VoiceRef.Data != "" {
		if req.Request.VoiceRef.Type != "base64" {
			bad("fake: voice_ref type")
			return
		}
		secs += 0.5
	}
	if req.Request.Text != "" {
		secs += 0.25
	}
	w.Header().Set("Content-Type", "application/json")
	out := tone(48000, 2, secs)
	fmt.Fprintf(w, `{"audio":%q,"sample_rate":48000,"channels":2}`, base64.StdEncoding.EncodeToString(out.bytes()))
}

// rt3 is the app's Magenta RealTime 3 on the fake server's one tiny file.
func rt3() Model {
	m := magentaRT3
	m.Dir, m.GGUF = "rt3", "m.gguf"
	m.Files = []File{{"m.gguf", "https://x/m.gguf", strings.Repeat("a", 64), 3}}
	return m
}

func trackWAV(secs float64, rate int) []byte { return tone(rate, 2, secs).bytes() }

func within(got, want float64) bool { return math.Abs(got-want) < 0.01 }

func TestMagentaEngineGate(t *testing.T) {
	m := magentaRT3
	for _, c := range []struct {
		engine string
		want   bool
	}{
		{"v0.9.6", false}, {"v0.9.8", false}, {"v0.10.0", false}, {EngineMain, true}, {"", false},
	} {
		if got := m.runsOn(c.engine); got != c.want {
			t.Errorf("unreleased family on %q: runs = %v, want %v", c.engine, got, c.want)
		}
	}
	// Once a release has it, the gate says that release and every later one: a version bump is
	// all it takes (Engine is then "v0.9.9", or the entry is deleted and the generated one stands).
	m.Engine = "v0.9.9"
	for _, c := range []struct {
		engine string
		want   bool
	}{
		{"v0.9.8", false}, {"v0.9.9", true}, {"v0.10.0", true}, {"v1.0.0", true}, {"v0.9.10", true}, {"v0.9.6", false}, {"dev", false}, {EngineMain, true},
	} {
		if got := m.runsOn(c.engine); got != c.want {
			t.Errorf("v0.9.9 family on %q: runs = %v, want %v", c.engine, got, c.want)
		}
	}
	if !(Model{}).runsOn("v0.9.6") {
		t.Error("a model with no Engine must run on every release")
	}
}

// The family is not in the pinned release, so the model is shown, can be installed, says why it
// cannot run, and is kept out of the server's config: a family the server does not know would
// stop the server from starting, and with it every other model.
func TestMagentaIsKeptOutOfTheServerOfAnEngineThatLacksIt(t *testing.T) {
	pinned := New(Options{Root: mustRoot(t)})
	m, ok := pinned.modelFor("audiocpp_magenta_realtime_3_base_q8_0")
	if !ok {
		t.Fatal("the app has no Magenta RealTime 3 model")
	}
	if !pinned.Runnable(m) {
		t.Fatalf("it does not run on the pinned %s, which has the family", Version)
	}
	// v0.9.8 without the mr3 build has no Magenta RealTime 3: the note says what is missing.
	p := New(Options{Root: mustRoot(t), Engine: "v0.9.8"})
	if p.Runnable(m) {
		t.Fatal("it runs on v0.9.8, which lacks the family")
	}
	note := p.EngineNote(m)
	for _, want := range []string{"Magenta RealTime 3", "audio.cpp v0.9.8-mr3-acemusic or newer", "pins audio.cpp v0.9.8", "Installing the files is allowed"} {
		if !strings.Contains(note, want) {
			t.Errorf("the note %q lacks %q", note, want)
		}
	}
	if !New(Options{Root: mustRoot(t), Engine: EngineMain}).Runnable(m) {
		t.Error("a build of audio.cpp's main branch does not run it")
	}

	// Installed, on an engine without the family: not served.
	s, fm := serverFixtureFor(t, "", rt3())
	s.Engine = "v0.9.8"
	if got := s.platform().installedModels(context.Background()); len(got) != 0 {
		t.Fatalf("an installed model the engine lacks is served: %v", got)
	}
	if _, err := s.Speak(context.Background(), SpeakRequest{Model: fm.ID, Input: "x"}); err == nil || !strings.Contains(err.Error(), "Magenta RealTime 3 Base Q8_0 needs") {
		t.Errorf("Speak on v0.9.8: %v", err)
	} else if !strings.Contains(err.Error(), "audio.cpp v0.9.8-mr3-acemusic or newer") {
		t.Errorf("Speak does not say what is missing: %v", err)
	}
	// And it is on the status page with the reason, for the page to say it plainly.
	var found bool
	for _, mi := range Status(context.Background(), s.root).Models {
		if mi.ID == "magenta-realtime-3-base-q8-0" {
			found = true
			if mi.NeedsEngine != "" || !mi.Accompanies || mi.Task != "music" || mi.Family != "magenta_realtime_3" {
				t.Errorf("status of the model: %+v", mi)
			}
		}
	}
	if !found {
		t.Error("the status has no Magenta RealTime 3")
	}
}

func TestMagentaPlaysAlongThroughTheTaskRoute(t *testing.T) {
	s, m := serverFixtureFor(t, "", rt3())
	s.Engine = EngineMain
	ctx := context.Background()
	if got := s.platform().installedModels(ctx); len(got) != 1 {
		t.Fatalf("the main-branch engine does not serve it: %v", got)
	}
	track := trackWAV(3, 44100)

	// With a track: the track sets the length (3 s), the words arrive (+0.25), the result is 48 kHz stereo.
	clip, err := s.Speak(ctx, SpeakRequest{Model: m.ID, Input: "warm electric bass", Audio: track, Options: map[string]any{"target_role": "bass"}})
	if err != nil {
		t.Fatal(err)
	}
	if !within(clip.Seconds, 3.25) || clip.WAV[22] != 2 {
		t.Errorf("track and words: %.3f s, %d channels", clip.Seconds, clip.WAV[22])
	}
	// A style clip and no words: the track alone sets the length, the clip arrives (+0.5), no text (a masked style).
	clip, err = s.Speak(ctx, SpeakRequest{Model: m.ID, Audio: track, Reference: tone(24000, 1, 1).bytes()})
	if err != nil {
		t.Fatal(err)
	}
	if !within(clip.Seconds, 3.5) {
		t.Errorf("track and style clip, no words: %.3f s", clip.Seconds)
	}
	// Nothing at all but a length: masked generation with no style.
	clip, err = s.Speak(ctx, SpeakRequest{Model: m.ID, Options: map[string]any{"duration_sec": 2.0}})
	if err != nil {
		t.Fatal(err)
	}
	if !within(clip.Seconds, 2) {
		t.Errorf("masked run: %.3f s", clip.Seconds)
	}
	// A track set to a rate other than 48 kHz goes in as it is: the server resamples.
	if clip, err = s.Speak(ctx, SpeakRequest{Model: m.ID, Audio: trackWAV(1, 22050)}); err != nil || !within(clip.Seconds, 1) {
		t.Errorf("22.05 kHz track: %v %v", clip.Seconds, err)
	}
}

func TestMagentaRefusesWhatItCanTell(t *testing.T) {
	s, m := serverFixtureFor(t, "", rt3())
	s.Engine = EngineMain
	sfx, _ := serverFixtureFor(t, "", sfxModel())
	huge := make([]byte, MaxProcessAudio+1)
	copy(huge, "RIFF")
	copy(huge[8:], "WAVE")
	for _, c := range []struct {
		name string
		srv  *Server
		req  SpeakRequest
		want string
	}{
		{"a length with a track", s, SpeakRequest{Model: m.ID, Audio: trackWAV(1, 44100), Options: map[string]any{"duration_sec": 5.0}}, "the track sets the length"},
		{"a track that is not a WAV", s, SpeakRequest{Model: m.ID, Audio: []byte("not a wav at all")}, "the track: not a WAV"},
		{"a track that is too long", s, SpeakRequest{Model: m.ID, Audio: huge}, "the track is"},
		{"a voice", s, SpeakRequest{Model: m.ID, Voice: "alba"}, "takes no voice or reference clip"},
		{"an unknown role", s, SpeakRequest{Model: m.ID, Options: map[string]any{"target_role": "kazoo"}}, "target_role"},
		{"a guidance out of range", s, SpeakRequest{Model: m.ID, Options: map[string]any{"role_guidance_scale": 9.0}}, "at most 4"},
		{"a style clip that is not a WAV", s, SpeakRequest{Model: m.ID, Reference: []byte("nope nope nope nope")}, "not a WAV"},
		// Only a model that listens takes a track; and only it may leave its text out.
		{"a track for a sound model", sfx, SpeakRequest{Model: "fakesfx", Input: "x", Audio: trackWAV(1, 44100)}, "takes no audio to play along with"},
		{"no text for a sound model", sfx, SpeakRequest{Model: "fakesfx"}, "the text is empty"},
	} {
		if _, err := c.srv.Speak(context.Background(), c.req); err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s: err = %v, want %q", c.name, err, c.want)
		}
	}
}

func TestMagentaTaskBody(t *testing.T) {
	m := magentaRT3
	var got struct {
		Request map[string]any `json:"request"`
	}
	read := func(b []byte) map[string]any {
		got.Request = nil
		if err := json.Unmarshal(b, &got); err != nil {
			t.Fatal(err)
		}
		return got.Request
	}
	// No words, no track, no clip: nothing but the options: the model has a masked style.
	if r := read(taskBody(m, "  ", map[string]any{"duration_sec": 4.0}, nil, nil)); r["text"] != nil || r["audio_base64"] != nil || r["voice_ref"] != nil || r["options"] == nil {
		t.Errorf("a bare request: %v", r)
	}
	r := read(taskBody(m, "flute", nil, []byte("RIFFxxxxWAVEa"), []byte("RIFFxxxxWAVEb")))
	if r["text"] != "flute" || r["audio_base64"] != base64.StdEncoding.EncodeToString([]byte("RIFFxxxxWAVEa")) {
		t.Errorf("text and track: %v", r)
	}
	if v, _ := r["voice_ref"].(map[string]any); v["type"] != "base64" || v["data"] != base64.StdEncoding.EncodeToString([]byte("RIFFxxxxWAVEb")) {
		t.Errorf("style clip: %v", r["voice_ref"])
	}
	// A sound model still sends its text, even blank (its prompt is required by the server).
	if r := read(taskBody(sfxModel(), "", nil, nil, nil)); r["text"] != "" {
		t.Errorf("a sound model's request: %v", r)
	}
}

// POST speech takes the track as "audio" and the style clip as "reference"; a track is refused for other models.
func TestTheSpeechRouteTakesATrackForMagentaOnly(t *testing.T) {
	s, m := serverFixtureFor(t, "", rt3())
	s.Engine = EngineMain
	h := NewHandler(s.root, "tok", nil)
	b64 := base64.StdEncoding.EncodeToString
	w := speechPost(t, h, map[string]any{"model": m.ID, "audio": "data:audio/wav;base64," + b64(trackWAV(2, 48000)), "reference": b64(tone(24000, 1, 1).bytes()), "inline": true})
	var res InlineResult
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &res) != nil || !within(res.Seconds, 2.5) {
		t.Fatalf("HTTP %d %s", w.Code, w.Body.String())
	}
	// With no style prompt the saved clip still has a text.
	w = speechPost(t, h, map[string]any{"model": m.ID, "audio": b64(trackWAV(1, 48000))})
	var saved Result
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &saved) != nil || saved.Wav == "" {
		t.Fatalf("saved: HTTP %d %s", w.Code, w.Body.String())
	}
	if meta, err := os.ReadFile(s.root.Dir() + "/" + saved.JSON); err != nil || !strings.Contains(string(meta), "(no style prompt)") {
		t.Errorf("the saved metadata: %v %s", err, meta)
	}
	if w := speechPost(t, h, map[string]any{"model": m.ID, "audio": "%%%"}); w.Code != 400 || !strings.Contains(w.Body.String(), "the audio is not base64") {
		t.Errorf("a bad track: HTTP %d %s", w.Code, w.Body.String())
	}
	if w := speechPost(t, h, map[string]any{"model": m.ID, "audio": b64(trackWAV(1, 48000)), "options": map[string]any{"duration_sec": 3}}); w.Code != 400 {
		t.Errorf("a length with a track: HTTP %d %s", w.Code, w.Body.String())
	}
	s2, _ := serverFixtureFor(t, "", sfxModel())
	if w := speechPost(t, NewHandler(s2.root, "tok", nil), map[string]any{"model": "fakesfx", "input": "x", "audio": b64(trackWAV(1, 48000))}); w.Code != 400 {
		t.Errorf("a track for a sound model: HTTP %d %s", w.Code, w.Body.String())
	}
}

// The catalog entries of the searcher and the app's model must say the same about the files:
// both were written by hand from one listing, and a wrong hash would fail the install.
func TestMagentaAppModelMatchesWhatTheInstallPlatformPins(t *testing.T) {
	m := magentaRT3
	if m.Package != "audiocpp_magenta_realtime_3_base_q8_0" || m.Task != "music" || !m.accompanies() || m.Engine != "v0.9.8-mr3-acemusic" {
		t.Fatalf("model: %+v", m)
	}
	f := m.Files[0]
	if f.Rel != m.GGUF || len(f.SHA256) != 64 || !strings.Contains(f.URL, "/Magenta-RealTime-3-GGUF/resolve/fb49737d6362de908cd4528406252ca534791cd1/") || f.Size < 3<<30 {
		t.Errorf("file: %+v", f)
	}
	if m.Repo != "audio-cpp/Magenta-RealTime-3-GGUF" {
		t.Errorf("repo %q", m.Repo)
	}
	// Every option of the model is one the spec lists, with its range, and the app checks them.
	if _, err := m.checkOptions(map[string]any{"target_role": "bass+drums", "role_guidance_scale": 3.6, "guidance_scale": -1.0, "top_k": 0.0, "use_mapper": false, "style_rvq_levels": 12.0, "seed": 4294967295.0}); err != nil {
		t.Errorf("valid options refused: %v", err)
	}
	for _, bad := range []map[string]any{{"top_k": 1025.0}, {"seed": -1.0}, {"audio_guidance_scale": 2.5}, {"style_rvq_levels": 13.0}, {"temperature": -0.1}} {
		if _, err := m.checkOptions(bad); err == nil {
			t.Errorf("%v accepted", bad)
		}
	}
	// It is an extension-catalog package like any other audio.cpp model: there is a card to install it from.
	if _, ok := ModelFor("audiocpp_magenta_realtime_3_base_q8_0"); !ok {
		t.Error("ModelFor")
	}
}

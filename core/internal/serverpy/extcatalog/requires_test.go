package extcatalog

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/audiocpp"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/requires"
)

// The extensions.json of the repository: every entry gets a requires, derived
// from what it is, and every name in it exists.
func TestRealCatalogRequires(t *testing.T) {
	root, err := filepath.Abs("../../../../")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(root, "extensions.json")); err != nil {
		t.Skipf("no extensions.json at %s", root)
	}
	s := New(Options{Root: root, Token: "tok"})
	g, err := s.RequiresGraph(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	uv, host, own, audio, onnx := 0, 0, 0, 0, 0
	for name, e := range g.Entries {
		if err := g.Check(name); err != nil {
			t.Errorf("%v", err)
		}
		switch strings.Join(e.Requires, ",") {
		case "uv":
			uv++
		case "main-python":
			host++
		case "audiocpp": // the audio.cpp models (P7)
			audio++
		case "onnx": // the onnx entry (P8)
			onnx++
		default:
			t.Errorf("%s requires %v", name, e.Requires)
		}
	}
	// P6 moves one engine at a time: 20 at the start, +1 for each converted
	// engine (Kokoro 21st, MMS and Vall-E-X 22nd and 23rd, Chatterbox and StyleTTS2 24th and 25th; ACE-Step, Demucs and Vocos 26th to 28th, RVC, Audio Separator and Resemble Enhance 29th to 31st, AP-BWE, PyRNNoise and Seamless M4T 32nd to 34th, CosyVoice, XTTS and Higgs V2 35th to 37th, VibeVoice, Kimi Audio and MiMo-Audio 38th to 40th; Model Downloader 41st, a built-in entry that ran in its own venv and was retired again once its page downloaded in Go, which makes 40; Whisper 41st, the builtin that ran in the Gradio host, now tts_webui_extension.whisper in its own venv; F5-TTS 42nd: its extension pins F5-TTS 1.1.10, the last release that accepts gradio 5, see LAB-49 and LAB-65.29; Kitten-ASR 46th, tts_webui_extension.kitten_asr in its own venv, and the second onnx entry, the pinned Kitten-ASR Small Enhanced model; Magenta RealTime 3 47th, tts_webui_extension.magenta_rt3 in its own venv, installed from this repository's engine-repos/ folder; Kyutai TTS 48th, tts_webui_extension.kyutai_tts in its own venv, with uv told to override moshi's torch<2.10; KaraFan 49th, tts_webui_extension.karafan in its own venv; PlayDiffusion 50th, tts_webui_extension.playdiffusion in its own venv; ACE Music v1 Flash 51st, tts_webui_extension.ace_music_flash in its own venv, which installs and drives the upstream acemusic service; SRT Tools 52nd, tts_webui_extension.srt_tools, a tool rather than an engine, in its own venv; VibeVoice Realtime and RVC Training 53rd and 54th: tts_webui_extension.vibevoice_realtime in its own venv, from the realtime/ folder of the VibeVoice extension; the third onnx entry is the pinned Basic Pitch model; UltraSinger 55th, tts_webui_extension.ultrasinger in its own venv).
	// The floor was 66 until the Gradio-only list, installer and MiniMax entries were retired (their pages live in the React UI now), then 62 until the four not-yet-available placeholders and CUDA Toolkit moved to the "planned" list of extensions.json, then 57 until the six built-in Gradio tabs that are React pages now (Extension Catalog, Gradio Settings, GPU Info, Installed Packages, Model Location, Log Viewer) were deleted, then 49 until the two Gradio History tabs (History, Gallery History), which are React pages now (/outputs/outputs, favorites, collections, gallery), were deleted, then 48 once the native Model Downloader entry was retired. Orpheus TTS, tts_webui_extension.orpheus in its own venv with llama.cpp from prebuilt wheels, is one more.
	if uv != 56 || audio != handWrittenAudioModels() || onnx != 3 || host+uv+own+audio+onnx != len(g.Entries) || len(g.Entries) < 48 {
		t.Errorf("uv=%d host=%d audio=%d of %d", uv, host, audio, len(g.Entries))
	}
}

func TestExplicitRequiresReplacesTheDerivedOne(t *testing.T) {
	s, root, _ := installStore(t)
	writeFile(t, root, "extensions.json", `{"tabs":[`+entry("a", "A", `"requires":["b"]`)+`,`+entry("b", "B")+`]}`)
	g, err := s.RequiresGraph(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(g.Entries["a"].Requires, ","); got != "b" {
		t.Errorf("a requires %q", got)
	}
	if got := strings.Join(g.Entries["b"].Requires, ","); got != "main-python" {
		t.Errorf("b requires %q", got)
	}
}

func TestBadRequiresIsALoadErrorNamingEntryAndName(t *testing.T) {
	s, root, _ := installStore(t)
	writeFile(t, root, "extensions.json", `{"tabs":[`+entry("a", "A", `"requires":["a b"]`)+`]}`)
	if _, err := s.RequiresGraph(context.Background()); err == nil || !strings.Contains(err.Error(), `a: requires: "a b"`) {
		t.Fatalf("got %v", err)
	}
	writeFile(t, root, "extensions.json", `{"tabs":[`+entry("uv", "Fake uv")+`]}`)
	if _, err := s.RequiresGraph(context.Background()); err == nil || !strings.Contains(err.Error(), "reserved") {
		t.Fatalf("reserved: %v", err)
	}
	writeFile(t, root, "extensions.json", `{"tabs":[`+entry("a", "A", `"requires":["nowhere"]`)+`]}`)
	g, err := s.RequiresGraph(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if err := g.Check("a"); err == nil || !strings.Contains(err.Error(), `a: requires "nowhere"`) {
		t.Fatalf("unknown: %v", err)
	}
}

// An entry that requires another entry installs it first, in order; removing
// the required one is refused while the other is installed.
func TestInstallsRequiredEntriesFirstAndRefusesRemovingThem(t *testing.T) {
	s, root, log := installStore(t)
	writeFile(t, root, "extensions.json", `{"tabs":[`+entry("top", "Top", `"requires":["base"]`)+`,`+entry("base", "Base")+`]}`)
	code, body := call(t, s.Handler(), "POST", Prefix+"install", `{"package_name":"top"}`, "tok")
	if code != 200 {
		t.Fatalf("install: %d %s", code, body)
	}
	for _, want := range []string{"Installing base (step 1 of 2)", "Installing top (step 2 of 2)"} {
		if !strings.Contains(body, want) {
			t.Errorf("stream lacks %q:\n%s", want, body)
		}
	}
	l := readLog(t, log)
	if len(l) != 2 || !strings.Contains(l[0], "example.com/base@main") || !strings.Contains(l[1], "example.com/top@main") {
		t.Fatalf("commands in order: %q", l)
	}

	// Removal: both own-venv entries, installed (their venv directories exist).
	writeFile(t, root, "extensions.json", `{"tabs":[`+entry("top", "Top", `"proxy":"native","requires":["base"]`)+`,`+entry("base", "Base", `"proxy":"native"`)+`]}`)
	s.opts.UV = uvStandIn(t, root)
	markUVInstalled(t, root, "CPU")
	for _, d := range []string{"top", "base"} {
		finishedVenv(t, root, d)
	}
	code, body = call(t, s.Handler(), "POST", Prefix+"uninstall", `{"package_name":"base"}`, "tok")
	if code != 400 || !strings.Contains(body, "cannot remove base: required by top") {
		t.Fatalf("uninstall base: %d %s", code, body)
	}
	if code, body = call(t, s.Handler(), "POST", Prefix+"uninstall", `{"package_name":"top"}`, "tok"); code != 200 {
		t.Fatalf("uninstall top: %d %s", code, body)
	}
}

func TestPastedEntryRequiresAreChecked(t *testing.T) {
	s, _, _ := installStore(t)
	bad := strings.Replace(goodEntry, `"package_name"`, `"requires": ["x y"], "package_name"`, 1)
	code, body := call(t, s.Handler(), "POST", Prefix+"install-entry", `{"entry":`+bad+`}`, "tok")
	if code != 400 || !strings.Contains(body, "requires") {
		t.Fatalf("bad requires: %d %s", code, body)
	}
}

// handWrittenAudioModels is how many audio.cpp models have a card in extensions.json:
// the hand-written ones. The generated ones get theirs from audioDerived (the store
// here has no audiocpp platform, so it adds none).
func handWrittenAudioModels() int {
	n := 0
	for _, m := range audiocpp.Models {
		if m.Source != "" {
			n++
		}
	}
	return n
}

// "mlx" is an accelerator, not an installable platform: provided on Apple silicon,
// otherwise an entry that requires it is refused with the reason, and mps's Apple
// choice is unchanged.
func TestMLXRequirementFollowsTheMachine(t *testing.T) {
	for _, have := range []bool{true, false} {
		s, root, _ := installStore(t)
		s.opts.MLX = func() bool { return have }
		writeFile(t, root, "extensions.json", `{"tabs":[`+entry("music", "Music", `"requires":["main-python","mlx"]`)+`]}`)
		g, err := s.RequiresGraph(context.Background())
		if err != nil {
			t.Fatal(err)
		}
		if err := g.Check("music"); err != nil {
			t.Fatal(err)
		}
		_, provided := g.Provided["mlx"]
		if provided != have {
			t.Fatalf("have=%v: provided=%v", have, provided)
		}
		var mlx requires.Req
		for _, r := range g.State("music") {
			if r.Name == "mlx" {
				mlx = r
			}
		}
		if have && mlx.State != "ready" || !have && (mlx.State != "missing" || mlx.Installable || !strings.Contains(mlx.Would, "Apple silicon")) {
			t.Errorf("have=%v: %+v", have, mlx)
		}
		p, err := g.Resolve("music")
		if err != nil {
			t.Fatal(err)
		}
		if blocked := len(p.Blocked) > 0; blocked == have {
			t.Errorf("have=%v: blocked=%v", have, p.Blocked)
		}
	}
}

func TestMLXIsAReservedName(t *testing.T) {
	s, root, _ := installStore(t)
	writeFile(t, root, "extensions.json", `{"tabs":[`+entry("mlx", "Fake MLX")+`]}`)
	if _, err := s.RequiresGraph(context.Background()); err == nil || !strings.Contains(err.Error(), "reserved") {
		t.Fatalf("got %v", err)
	}
}

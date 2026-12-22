package onnx

import (
	"slices"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// snapshotEntries is every model asset of the committed release lists.
func snapshotEntries(t *testing.T) []modelcatalog.Entry {
	t.Helper()
	var out []modelcatalog.Entry
	for _, r := range modelcatalog.SherpaReleases {
		assets, _, ok := modelcatalog.SnapshotAssets(r.Tag)
		if !ok {
			t.Fatalf("no committed list for %s", r.Tag)
		}
		for _, a := range assets {
			e := modelcatalog.NewEntry(r.Tag, a.Name)
			e.SHA256 = modelcatalog.Checksum(r.Tag, a.Name, a.Digest)
			out = append(out, e)
		}
	}
	return out
}

// Assets whose family no released sherpa-onnx can load yet are listed with the reason,
// not offered; their older siblings still run.
func TestFamiliesAfterTheLastReleaseAreRefused(t *testing.T) {
	refused := map[string]bool{"fire_red_vad": false, "nemotron-3-diarization": false, "cohere-transcribe-2.": false}
	for _, e := range snapshotEntries(t) {
		for part := range refused {
			if !strings.Contains(e.Name, part) {
				continue
			}
			refused[part] = true
			if n := NeedForEntry(e); n.Runnable || !strings.Contains(n.Reason, "not in a release yet") {
				t.Errorf("%s: %+v", e.Name, n)
			}
		}
		for _, older := range []string{"silero_vad.onnx", "cohere-transcribe-14-lang", "pyannote-segmentation-3-0"} {
			if strings.Contains(e.Name, older) && !strings.Contains(e.Name, "-fp16") {
				if n := NeedForEntry(e); !n.Runnable {
					t.Errorf("%s no longer runs: %s", e.Name, n.Reason)
				}
			}
		}
	}
	for part, seen := range refused {
		if !seen {
			t.Errorf("the committed lists have no %s", part)
		}
	}
}

// No asset may belong to two kinds: which one ran it would depend on their names.
// It also logs what each kind takes, which a new kind's author checks against the
// family (go test -run TestKindsDoNotOverlap -v).
func TestKindsDoNotOverlap(t *testing.T) {
	count, example := map[string]int{}, map[string][]string{}
	for _, e := range snapshotEntries(t) {
		var took []string
		for _, k := range Kinds() {
			if slices.Contains(k.Releases, e.Release) && k.Match(e) {
				took = append(took, k.Name)
			}
		}
		if len(took) > 1 {
			t.Errorf("%s is matched by %v", e.Name, took)
		}
		if len(took) == 1 && NeedForEntry(e).Runnable {
			count[took[0]]++
			if len(example[took[0]]) < 3 {
				example[took[0]] = append(example[took[0]], e.Name)
			}
		}
	}
	for _, k := range Kinds() {
		if k.PinnedOnly {
			if count[k.Name] != 0 || !slices.ContainsFunc(Models(), func(m Model) bool { return m.Kind == k.Name }) {
				t.Errorf("kind %s is pinned-only: it takes no listed asset and a pinned model has to use it", k.Name)
			}
		} else if count[k.Name] == 0 {
			t.Errorf("kind %s runs nothing in the committed lists", k.Name)
		}
		t.Logf("%-20s %4d runnable, e.g. %v", k.Name, count[k.Name], example[k.Name])
	}
}

// Every listed asset has a checksum: without one it could not be installed.
func TestEverySnapshotAssetHasAChecksum(t *testing.T) {
	for _, e := range snapshotEntries(t) {
		if !sha256Re.MatchString(e.SHA256) {
			t.Errorf("%s/%s has no checksum", e.Release, e.Name)
		}
	}
}

func TestIsStreaming(t *testing.T) {
	for name, want := range map[string]bool{
		"sherpa-onnx-streaming-zipformer-en-2023-06-26.tar.bz2": true,
		"sherpa-onnx-online-punct-en-2024-08-06.tar.bz2":        true,
		"sherpa-onnx-nemo-ctc-fa-x-non-streaming-2026.tar.bz2":  false,
		"sherpa-onnx-whisper-tiny.en.tar.bz2":                   false,
	} {
		if IsStreaming(name) != want {
			t.Errorf("%s: %v", name, !want)
		}
	}
}

func TestDirForKeepsLongNamesApart(t *testing.T) {
	a := dirFor("sherpa-onnx-streaming-zipformer-bilingual-zh-en-2023-02-20")
	b := dirFor("sherpa-onnx-streaming-zipformer-bilingual-zh-en-2023-02-20-mobile")
	if a == b || len(a) > 40 || len(b) > 40 {
		t.Fatalf("%q %q", a, b)
	}
	if got := dirFor("vits-piper-en_US-amy-low"); got != "piper-en_US-amy-low" {
		t.Fatalf("a short name stays readable: %q", got)
	}
}

func TestOldEntryLayoutLoads(t *testing.T) {
	d := newOnDemand(t)
	mustWriteEntry(t, d.p, `{"package":"onnx:vits-piper-en_US-amy-low","platform":"onnx","model":{"Package":"onnx:vits-piper-en_US-amy-low",
		"Dir":"piper-en_US-amy-low","Kind":"vits","Engine":"v1.13.8","User":true,
		"Layout":{"Model":"en_US-amy-low.onnx","Voices":"","Tokens":"tokens.txt","DataDir":"espeak-ng-data","Lexicon":""}}}`, "piper-en_US-amy-low")
	ms := d.p.UserModels()
	if len(ms) != 1 || ms[0].Layout[RoleModel] != "en_US-amy-low.onnx" || ms[0].Layout[RoleLexicon] != "" {
		t.Fatalf("%+v", ms)
	}
}

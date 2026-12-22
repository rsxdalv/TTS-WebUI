package onnx

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

func TestZipvoiceMatches(t *testing.T) {
	k := registry["zipvoice"]
	var runnable, refused []string
	for _, e := range snapshotEntries(t) {
		if !slices.Contains(k.Releases, e.Release) || !k.Match(e) {
			continue
		}
		if k.Refuse(e) != "" {
			refused = append(refused, e.Name)
		} else {
			runnable = append(runnable, e.Name)
		}
	}
	t.Logf("zipvoice: %d runnable %v, %d refused %v", len(runnable), runnable, len(refused), refused)
	if len(runnable) != 2 || len(refused) != 2 {
		t.Errorf("want 2 runnable and 2 refused (the first archives), got %d and %d", len(runnable), len(refused))
	}
	for _, n := range refused {
		if strings.Contains(n, "int8") || strings.Contains(n, "fp32") {
			t.Errorf("%s is refused but has the new layout", n)
		}
	}
	if !k.Reference || !k.ReferenceText {
		t.Error("zipvoice clones from a clip and its words")
	}
}

func TestZipvoiceNeedsTheVocoder(t *testing.T) {
	k := registry["zipvoice"]
	e := modelcatalog.NewEntry("tts-models", "sherpa-onnx-zipvoice-distill-int8-zh-en-emilia.tar.bz2")
	n := k.Needs(e)
	if len(n) != 1 || n[0].Name != "vocos_24khz.onnx" || n[0].Release != modelcatalog.VocoderRelease || n[0].Role != RoleVocoder {
		t.Fatalf("needs %+v", n)
	}
	if _, _, ok := modelcatalog.SnapshotAssets(n[0].Release); !ok {
		t.Fatal("no committed list for the vocoder release")
	}
	if !sha256Re.MatchString(modelcatalog.Checksum(n[0].Release, n[0].Name, "")) && !sha256Re.MatchString(findDigest(t, n[0])) {
		t.Error("the vocoder has no checksum")
	}
}

func findDigest(t *testing.T, d Dependency) string {
	assets, _, _ := modelcatalog.SnapshotAssets(d.Release)
	for _, a := range assets {
		if a.Name == d.Name {
			return modelcatalog.Checksum(d.Release, d.Name, a.Digest)
		}
	}
	return ""
}

func TestZipvoiceDiscoverAndArgs(t *testing.T) {
	k := registry["zipvoice"]
	for name, files := range map[string][]string{
		"int8": {"encoder.int8.onnx", "decoder.int8.onnx"},
		"fp32": {"encoder.onnx", "decoder.onnx"},
	} {
		dir := t.TempDir()
		for _, f := range append(files, "tokens.txt", "lexicon.txt") {
			if err := os.WriteFile(filepath.Join(dir, f), nil, 0o644); err != nil {
				t.Fatal(err)
			}
		}
		if _, err := k.Discover(dir); err == nil {
			t.Errorf("%s: no espeak-ng-data and Discover said yes", name)
		}
		if err := os.Mkdir(filepath.Join(dir, "espeak-ng-data"), 0o755); err != nil {
			t.Fatal(err)
		}
		l, err := k.Discover(dir)
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if l[RoleEncoder] != files[0] || l[RoleDecoder] != files[1] || l[RoleLexicon] != "lexicon.txt" {
			t.Errorf("%s: layout %v", name, l)
		}
		l[RoleVocoder] = "deps/Vocoder/vocos_24khz.onnx"
		args := strings.Join(k.Args(dir, l), " ")
		for _, want := range []string{"--zipvoice-encoder=" + filepath.Join(dir, files[0]), "--zipvoice-decoder=", "--zipvoice-tokens=", "--zipvoice-data-dir=", "--zipvoice-lexicon=", "--zipvoice-vocoder=" + filepath.Join(dir, "deps", "Vocoder", "vocos_24khz.onnx")} {
			if !strings.Contains(args, want) {
				t.Errorf("%s: args %q lack %q", name, args, want)
			}
		}
	}
	if _, err := k.Discover(t.TempDir()); err == nil {
		t.Error("an empty folder was accepted")
	}
}

func TestZipvoiceRunArgs(t *testing.T) {
	k := registry["zipvoice"]
	in := RunInput{OutDir: "/o", Text: "hello", Reference: "/r.wav", ReferenceText: "words", Options: map[string]string{"num-steps": "4"}}
	got := k.RunArgs(Layout{}, in)
	want := []string{"--num-steps=4", "--reference-audio=/r.wav", "--reference-text=words", "--output-filename=" + filepath.Join("/o", "out.wav"), "hello"}
	if !slices.Equal(got, want) {
		t.Errorf("got %q want %q", got, want)
	}
	in.Options = map[string]string{"num-steps": "--evil"}
	if a := k.RunArgs(Layout{}, in); slices.ContainsFunc(a, func(s string) bool { return strings.Contains(s, "evil") }) {
		t.Errorf("a bad option got through: %q", a)
	}
}

// runtimev2: what the v2 runtimes' --help says (testdata/help-v2, read on 2026-12-09).
func TestRuntimeV2HelpMatchesTheKinds(t *testing.T) {
	read := func(name string) string {
		b, err := os.ReadFile(filepath.Join("testdata", "help-v2", name))
		if err != nil {
			t.Fatal(err)
		}
		return string(b)
	}
	if strings.Contains(read("sherpa-onnx-offline.v2.0.3.txt"), "w2v-bert") {
		t.Error("v2.0.3 has an option for w2v-BERT: give the kind engine v2.0.3 or move to v2.0.4")
	}
	if !strings.Contains(read("sherpa-onnx-offline.v2.0.4.txt"), "--w2v-bert-ctc ") {
		t.Error("v2.0.4 has no --w2v-bert-ctc")
	}
	// the old ZipVoice layout has no option of its own in any runtime: the files go to the same ones
	for _, v := range []string{"v2.0.3", "v2.0.4"} {
		h := read("sherpa-onnx-offline-tts." + v + ".txt")
		for _, o := range []string{"--zipvoice-encoder ", "--zipvoice-decoder ", "--zipvoice-lexicon ", "--zipvoice-tokens "} {
			if !strings.Contains(h, o) {
				t.Errorf("%s: no %s", v, o)
			}
		}
		if strings.Contains(h, "pinyin") {
			t.Errorf("%s reads pinyin.raw", v)
		}
	}
	e := modelcatalog.NewEntry("tts-models", "sherpa-onnx-zipvoice-zh-en-emilia.tar.bz2")
	if r := refuseZipvoiceOld(e); !strings.Contains(r, "lexicon-en-us.txt") {
		t.Errorf("the old zipvoice reason does not say why: %q", r)
	}
}

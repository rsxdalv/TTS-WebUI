package audiocpp

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
)

// A model with a bundle (Kokoro's eSpeak files out of a wheel) keeps only the
// members it asked for, checks the zip first, and does not download it twice.
func bundleFixture(t *testing.T, wheel map[string]string, mutate func(*Bundle)) (*Platform, Model, *atomic.Int32) {
	t.Helper()
	gguf := []byte(strings.Repeat("g", 3000))
	zdata, zsha := zipOf(t, wheel)
	var hits atomic.Int32
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		if strings.HasSuffix(r.URL.Path, ".whl") {
			w.Write(zdata)
			return
		}
		w.Write(gguf)
	}))
	t.Cleanup(srv.Close)
	b := Bundle{Name: "eSpeak", URL: srv.URL + "/e.whl", SHA256: zsha, Size: int64(len(zdata)),
		Take: [][2]string{{"pkg/espeak-ng.dll", "espeak/espeak-ng.dll"}, {"pkg/espeak-ng-data/", "espeak/espeak-ng-data/"}}}
	if mutate != nil {
		mutate(&b)
	}
	m := Model{Package: "audiocpp_fake", ID: "fake", Dir: "fake", GGUF: "m.gguf", Espeak: "espeak",
		Files:   []File{{"m.gguf", srv.URL + "/m.gguf", sum(gguf), int64(len(gguf))}},
		Bundles: []Bundle{b}}
	f := newFixture(t, map[string]string{serverName(): "x"}, nil)
	p := New(Options{Root: f.p.root, Archive: f.p.archive, Client: srv.Client(), Models: []Model{m}})
	if err := p.Install(context.Background(), func(string) {}); err != nil {
		t.Fatal(err)
	}
	return p, m, &hits
}

var wheelFiles = map[string]string{
	"pkg/__init__.py":              "not wanted",
	"pkg/espeak-ng.dll":            "dll",
	"pkg/espeak-ng-data/en_dict":   "dict",
	"pkg/espeak-ng-data/voices/af": "voice",
	"pkg-1.0.dist-info/METADATA":   "not wanted",
}

func TestABundleKeepsOnlyWhatItAskedForAndIsNotFetchedTwice(t *testing.T) {
	p, m, hits := bundleFixture(t, wheelFiles, nil)
	e := platform.Entry{Package: "audiocpp_fake"}
	ctx := context.Background()
	if !p.Create(ctx, e, func(string) {}) {
		t.Fatal("Create failed")
	}
	dir := p.ModelDir(m)
	for rel, want := range map[string]string{"espeak/espeak-ng.dll": "dll", "espeak/espeak-ng-data/en_dict": "dict", "espeak/espeak-ng-data/voices/af": "voice"} {
		if b, err := os.ReadFile(filepath.Join(dir, filepath.FromSlash(rel))); err != nil || string(b) != want {
			t.Errorf("%s = %q, %v", rel, b, err)
		}
	}
	for _, not := range []string{"espeak/__init__.py", "__init__.py", "pkg-1.0.dist-info"} {
		if _, err := os.Stat(filepath.Join(dir, filepath.FromSlash(not))); err == nil {
			t.Errorf("%s was kept", not)
		}
	}
	if left, _ := filepath.Glob(filepath.Join(dir, "bundle-*.zip*")); len(left) != 0 {
		t.Errorf("the zip was left behind: %v", left)
	}
	n := hits.Load()
	if !p.Create(ctx, e, func(string) {}) || hits.Load() != n {
		t.Error("a second Create downloaded again")
	}
}

func TestABundleWithAWrongChecksumInstallsNothing(t *testing.T) {
	p, m, _ := bundleFixture(t, wheelFiles, func(b *Bundle) { b.SHA256 = strings.Repeat("0", 64) })
	var lines []string
	if p.Create(context.Background(), platform.Entry{Package: "audiocpp_fake"}, func(l string) { lines = append(lines, l) }) {
		t.Fatal("Create accepted a zip with the wrong checksum")
	}
	if !strings.Contains(strings.Join(lines, "\n"), "checksum mismatch") {
		t.Errorf("lines = %v", lines)
	}
	if st := p.EntryStatus(context.Background(), platform.Entry{Package: "audiocpp_fake"}); st.Installed {
		t.Errorf("installed: %+v", st)
	}
	if _, err := os.Stat(filepath.Join(p.ModelDir(m), "espeak")); err == nil {
		t.Error("espeak/ exists after a refused zip")
	}
}

func TestABundleThatLostAMemberIsRefused(t *testing.T) {
	p, _, _ := bundleFixture(t, map[string]string{"pkg/__init__.py": "x", "pkg/espeak-ng.dll": "dll"}, nil)
	var lines []string
	if p.Create(context.Background(), platform.Entry{Package: "audiocpp_fake"}, func(l string) { lines = append(lines, l) }) {
		t.Fatal("Create accepted a zip without the data folder")
	}
	if !strings.Contains(strings.Join(lines, "\n"), "nothing named pkg/espeak-ng-data/") {
		t.Errorf("lines = %v", lines)
	}
	if p.EntryStatus(context.Background(), platform.Entry{Package: "audiocpp_fake"}).Installed {
		t.Error("installed with a missing member")
	}
}

func TestABundleCannotWriteOutsideTheModelFolder(t *testing.T) {
	p, m, _ := bundleFixture(t, map[string]string{"pkg/espeak-ng.dll": "dll", "pkg/espeak-ng-data/../../evil": "x"}, nil)
	_ = m
	if p.Create(context.Background(), platform.Entry{Package: "audiocpp_fake"}, func(string) {}) {
		t.Fatal("Create accepted a member with ..")
	}
}

func TestEspeakEnvPutsTheModelFolderFirst(t *testing.T) {
	p, m, _ := bundleFixture(t, wheelFiles, nil)
	if !p.Create(context.Background(), platform.Entry{Package: m.Package}, func(string) {}) {
		t.Fatal("Create failed")
	}
	env := espeakEnv(p, []Model{m})
	dir := filepath.Join(p.ModelDir(m), "espeak")
	var path, data string
	for _, kv := range env {
		switch {
		case strings.HasPrefix(kv, "PATH="):
			path = strings.TrimPrefix(kv, "PATH=")
		case strings.HasPrefix(kv, "ESPEAK_DATA_PATH="):
			data = strings.TrimPrefix(kv, "ESPEAK_DATA_PATH=")
		}
	}
	if data != dir || !strings.HasPrefix(path, dir+string(os.PathListSeparator)) {
		t.Errorf("env = %v", env)
	}
	if got := espeakEnv(p, []Model{{Package: "x"}}); got != nil {
		t.Errorf("a model with no eSpeak got %v", got)
	}
}

// A model installed before it brought its own eSpeak has no folder: the server must get a
// copy that is there, not the missing one.
func TestEspeakEnvSkipsAModelWithNoCopyOnDisk(t *testing.T) {
	p, m, _ := bundleFixture(t, wheelFiles, nil)
	if !p.Create(context.Background(), platform.Entry{Package: m.Package}, func(string) {}) {
		t.Fatal("Create failed")
	}
	old := Model{Package: "audiocpp_old", Dir: "old", Espeak: "espeak"}
	want := "ESPEAK_DATA_PATH=" + filepath.Join(p.ModelDir(m), "espeak")
	for _, models := range [][]Model{{m, old}, {old, m}} {
		if env := espeakEnv(p, models); len(env) != 2 || env[0] != want {
			t.Errorf("env = %v, want %s first", env, want)
		}
	}
	if env := espeakEnv(p, []Model{old}); env != nil {
		t.Errorf("with no copy at all: %v", env)
	}
}

func TestTheFamiliesThatNeedEspeakGetItOnWindows(t *testing.T) {
	for family := range espeakFamilies {
		m := withEspeak(Model{Family: family, License: "MIT"}, "windows")
		if m.Espeak != "espeak" || len(m.Bundles) != 1 || m.Bundles[0].SHA256 != espeakBundle.SHA256 || !strings.Contains(m.License, "GPL") {
			t.Errorf("%s: %+v", family, m)
		}
		if l := withEspeak(Model{Family: family}, "linux"); l.Espeak != "" || l.Bundles != nil {
			t.Errorf("%s on linux uses the system's eSpeak, got %+v", family, l)
		}
	}
	if m := withEspeak(Model{Family: "chatterbox"}, "windows"); m.Espeak != "" || m.Bundles != nil {
		t.Errorf("a family with no eSpeak got one: %+v", m)
	}
	// Every family named is one the app offers, so a rename in the generated list shows up here.
	offered := map[string]bool{}
	for _, m := range Models {
		offered[m.Family] = true
	}
	for family := range espeakFamilies {
		if !offered[family] {
			t.Errorf("%s is not an offered family", family)
		}
	}
}

func TestPinnedBundlesAreChecksummedHTTPS(t *testing.T) {
	sha64 := regexp.MustCompile(`^[0-9a-f]{64}$`)
	for _, m := range Models {
		if (m.Espeak != "") != (len(m.Bundles) > 0) {
			t.Errorf("%s: Espeak %q and %d bundles do not go together", m.Package, m.Espeak, len(m.Bundles))
		}
		for _, b := range m.Bundles {
			if !sha64.MatchString(b.SHA256) || !strings.HasPrefix(b.URL, "https://") || b.Size == 0 || len(b.Take) == 0 {
				t.Errorf("%s: bundle %+v", m.Package, b)
			}
		}
	}
	k, ok := ModelFor("audiocpp_kokoro_82m")
	if !ok || len(k.Voices) != 49 || !k.HasVoice("af_heart") || !k.HasVoice("zf_xiaobei") || k.HasVoice("jf_alpha") {
		t.Errorf("kokoro = %+v %v", k.Voices, ok)
	}
}

package react_ui_backend

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func diskGet(t *testing.T, h http.Handler, path string) map[string]any {
	t.Helper()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", path, nil))
	if rec.Code != 200 {
		t.Fatalf("%s: %d %s", path, rec.Code, rec.Body)
	}
	var got map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	return got
}

func TestDiskFreeSpaceOfTheInstallFolder(t *testing.T) {
	root := t.TempDir()
	got := diskGet(t, newDisk(root, func(string) []string { return nil }, time.Second, time.Minute), "/api/go-data/disk")
	if got["known"] != true || got["free"].(float64) <= 0 || got["total"].(float64) < got["free"].(float64) || got["path"] != root {
		t.Fatalf("%v", got)
	}
}

func TestDiskUsageCountsTheAppsFoldersAndTheHFCacheOnce(t *testing.T) {
	root := t.TempDir()
	hfWrite(t, filepath.Join(root, "outputs", "a", "x.wav"), "0123456789")       // 10
	hfWrite(t, filepath.Join(root, "data", "models", "m.bin"), "012345")         // 6
	hfWrite(t, filepath.Join(root, "cache", "huggingface", "hub", "b"), "01234") // 5, inside Cache
	outside := filepath.Join(t.TempDir(), "hub")
	hfWrite(t, filepath.Join(outside, "blob"), "0123") // 4, outside the install folder
	env := func(string) []string { return []string{"HF_HUB_CACHE=" + outside} }

	got := diskGet(t, newDisk(root, env, 5*time.Second, time.Minute), "/api/go-data/disk/usage")
	by := map[string]map[string]any{}
	for _, f := range got["folders"].([]any) {
		m := f.(map[string]any)
		by[m["name"].(string)] = m
	}
	for name, n := range map[string]float64{"Outputs": 10, "Data (models, chats, database)": 6, "Cache": 5, "Hugging Face cache": 4} {
		if by[name] == nil || by[name]["bytes"].(float64) != n {
			t.Errorf("%s: %v", name, by[name])
		}
	}
	if _, listed := by["Voices"]; listed {
		t.Error("a folder that does not exist is listed")
	}
	if got["bytes"].(float64) != 25 { // 10 + 6 + 5 + 4
		t.Errorf("total %v", got["bytes"])
	}

	// the HF cache inside the install folder is counted once, in its parent
	env = func(string) []string {
		return []string{"HF_HUB_CACHE=" + filepath.Join(root, "cache", "huggingface", "hub")}
	}
	got = diskGet(t, newDisk(root, env, 5*time.Second, time.Minute), "/api/go-data/disk/usage")
	if got["bytes"].(float64) != 21 { // 10 + 6 + 5
		t.Errorf("total with the cache inside: %v", got["bytes"])
	}
	for _, f := range got["folders"].([]any) {
		if m := f.(map[string]any); m["name"] == "Hugging Face cache" && m["inside"] != "Cache" {
			t.Errorf("not marked as inside Cache: %v", m)
		}
	}
}

func TestDiskUsageStopsAtTheDeadlineAndSaysSo(t *testing.T) {
	root := t.TempDir()
	for i := 0; i < 600; i++ {
		hfWrite(t, filepath.Join(root, "outputs", "f"+string(rune('a'+i%26)), time.Duration(i).String()), "x")
	}
	n, partial := dirBytes(filepath.Join(root, "outputs"), time.Now().Add(-time.Second))
	if !partial || n >= 600 {
		t.Fatalf("n=%d partial=%v", n, partial)
	}
}

func TestDiskUsageIsKeptForAWhile(t *testing.T) {
	root := t.TempDir()
	hfWrite(t, filepath.Join(root, "outputs", "x"), "123")
	// (the HF cache is pointed at a folder that is not there: with no setting it would be the real one)
	h := newDisk(root, func(string) []string { return []string{"HF_HUB_CACHE=" + filepath.Join(root, "nothing")} }, time.Second, time.Minute)
	diskGet(t, h, "/api/go-data/disk/usage")
	if err := os.WriteFile(filepath.Join(root, "outputs", "y"), []byte("1234"), 0o644); err != nil {
		t.Fatal(err)
	}
	if got := diskGet(t, h, "/api/go-data/disk/usage"); got["bytes"].(float64) != 3 {
		t.Fatalf("walked again: %v", got["bytes"])
	}
}

func TestDiskClaimIsRegistered(t *testing.T) {
	for _, n := range ClaimNames() {
		if n == "go-disk" {
			return
		}
	}
	t.Fatal("go-disk is not a registered claim")
}

func TestDiskPlatformsSizesEachPlatformsPartsAndModels(t *testing.T) {
	root := t.TempDir()
	hfWrite(t, filepath.Join(root, "platforms", "audiocpp", "bin", "server.exe"), "0123456789")      // 10, a part
	hfWrite(t, filepath.Join(root, "platforms", "audiocpp", "models", "kokoro", "a.gguf"), "012345") // 6
	hfWrite(t, filepath.Join(root, "platforms", "audiocpp", "models", "kokoro", "b.bin"), "01")      // 2, same model
	hfWrite(t, filepath.Join(root, "platforms", "audiocpp", "models", "piper", "p.gguf"), "0123")    // 4
	hfWrite(t, filepath.Join(root, "platforms", "audiocpp", "platform.json"), "{}")                  // 2, a part (a file)
	hfWrite(t, filepath.Join(root, "platforms", "onnx", "runtime", "lib.dll"), "012")                // 3
	hfWrite(t, filepath.Join(root, "platforms", "stray.txt"), "xxxx")                                // not in a platform

	got := diskGet(t, newDisk(root, func(string) []string { return nil }, 5*time.Second, time.Minute), "/api/go-data/disk/platforms")
	by := map[string]map[string]any{}
	for _, p := range got["platforms"].([]any) {
		m := p.(map[string]any)
		by[m["name"].(string)] = m
	}
	ac, ox := by["audiocpp"], by["onnx"]
	if ac == nil || ox == nil || len(by) != 2 {
		t.Fatalf("platforms: %v", got)
	}
	if ac["bytes"].(float64) != 24 || ox["bytes"].(float64) != 3 || got["bytes"].(float64) != 27 {
		t.Errorf("bytes: audiocpp %v onnx %v total %v", ac["bytes"], ox["bytes"], got["bytes"])
	}
	models := ac["models"].([]any)
	if len(models) != 2 || models[0].(map[string]any)["dir"] != "kokoro" || models[0].(map[string]any)["bytes"].(float64) != 8 {
		t.Errorf("models (largest first): %v", models)
	}
	parts := ac["parts"].([]any)
	if len(parts) != 2 || parts[0].(map[string]any)["name"] != "bin" || parts[0].(map[string]any)["bytes"].(float64) != 10 {
		t.Errorf("parts: %v", parts)
	}
	if ox["models"] == nil || len(ox["models"].([]any)) != 0 {
		t.Errorf("a platform with no models has an empty list: %v", ox["models"])
	}
}

func TestDiskFreshMeasuresAgain(t *testing.T) {
	root := t.TempDir()
	hfWrite(t, filepath.Join(root, "platforms", "onnx", "models", "m", "a"), "0123456789")
	h := newDisk(root, func(string) []string { return nil }, 5*time.Second, time.Hour)
	bytes := func(path string) float64 { return diskGet(t, h, path)["bytes"].(float64) }
	if bytes("/api/go-data/disk/platforms") != 10 {
		t.Fatal("first measure")
	}
	if err := os.RemoveAll(filepath.Join(root, "platforms", "onnx", "models", "m")); err != nil {
		t.Fatal(err)
	}
	if got := bytes("/api/go-data/disk/platforms"); got != 10 {
		t.Errorf("kept answer: %v", got)
	}
	if got := bytes("/api/go-data/disk/platforms?fresh=1"); got != 0 {
		t.Errorf("fresh: %v", got)
	}
}

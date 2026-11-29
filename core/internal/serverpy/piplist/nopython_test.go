package piplist

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/paths"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/detect"
)

func TestNoPythonIsAState(t *testing.T) {
	for name, run := range map[string][]string{
		"no program":     {"definitely-not-a-program"},
		"no python path": nil,
	} {
		dir := t.TempDir()
		s := New(Options{Root: dir, Token: "tok", Platform: prefixed(t, dir, run)})
		if name == "no python path" {
			t.Setenv("PATH", t.TempDir())
		}
		if _, err := s.List(context.Background()); !errors.Is(err, ErrNoPython) {
			t.Errorf("%s: %v", name, err)
		}
	}
	// An install with no main Python env (the default) has nothing to list.
	dir := t.TempDir()
	root, err := paths.New(dir)
	if err != nil {
		t.Fatal(err)
	}
	s := New(Options{Root: dir, Token: "tok", Platform: detect.Detect(detect.Options{Root: root})})
	r := httptest.NewRequest("GET", Path, nil)
	r.RemoteAddr = "127.0.0.1:1"
	r.Header.Set(TokenHeader, "tok")
	w := httptest.NewRecorder()
	s.Handler().ServeHTTP(w, r)
	if w.Code != http.StatusConflict || !strings.Contains(w.Body.String(), `"code":"no_python"`) {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
}

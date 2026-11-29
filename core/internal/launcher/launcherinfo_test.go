package launcher

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestLauncherInfoAnswersThePortWithTheToken(t *testing.T) {
	launcherPorts.Store("root-x", 7700)
	t.Cleanup(func() { launcherPorts.Delete("root-x") })
	h := launcherInfoHandler("tok", "root-x")

	for name, tc := range map[string]struct {
		method, token string
		code          int
	}{
		"no token": {http.MethodGet, "", 403},
		"post":     {http.MethodPost, "tok", 405},
		"ok":       {http.MethodGet, "tok", 200},
	} {
		req := httptest.NewRequest(tc.method, launcherInfoPath, nil)
		if tc.token != "" {
			req.Header.Set("X-TTS-Core-Token", tc.token)
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != tc.code {
			t.Errorf("%s: %d %s", name, rec.Code, rec.Body.String())
		}
		if tc.code == 200 && !strings.Contains(rec.Body.String(), `"launcherPort":7700`) {
			t.Errorf("%s: %s", name, rec.Body.String())
		}
	}
}

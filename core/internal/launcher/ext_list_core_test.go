package launcher

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/serverpy/extcatalog"
)

func TestCoreExtListNeedsTheToken(t *testing.T) {
	h := coreExtList(&extHost{}, "secret")
	for _, token := range []string{"", "wrong"} {
		r := httptest.NewRequest(http.MethodGet, coreExtListPath, nil)
		if token != "" {
			r.Header.Set(extcatalog.TokenHeader, token)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != http.StatusForbidden {
			t.Errorf("token %q: %d, want 403", token, w.Code)
		}
	}
}

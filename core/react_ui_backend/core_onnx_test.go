package react_ui_backend

import (
	"net/http/httptest"
	"strings"
	"testing"
)

// The model catalog of the onnx platform is reached through the front port: the
// same path under the control API, with its query, and a refresh without a body.
func TestOnnxCatalogRelay(t *testing.T) {
	f := newFakeCore(t)
	core := &Core{}
	core.Set(f.srv.URL, fakeToken)
	h, err := NewHandler(Config{Root: exportFixture(t), Port: testPort, Routes: routes(t, "core-onnx"), Core: core})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	front := srv.URL

	if resp := request(t, "GET", front+"/api/go-data/onnx/catalog/models?q=amy+low&task=tts", nil, nil); resp.StatusCode != 200 {
		t.Fatalf("models: %d", resp.StatusCode)
	}
	if resp := request(t, "GET", front+"/api/go-data/onnx/catalog/files?name=Xenova%2Fwhisper-tiny.en", nil, nil); resp.StatusCode != 200 {
		t.Fatalf("files: %d", resp.StatusCode)
	}
	if resp := request(t, "POST", front+"/api/go-data/onnx/catalog/refresh", nil, nil); resp.StatusCode != 200 {
		t.Fatalf("refresh without a body: %d", resp.StatusCode)
	}
	// an encoded ? in the path must not turn into a query of its own
	request(t, "GET", front+"/api/go-data/onnx/catalog/models%3Fq=x", nil, nil)

	seen := strings.Join(f.requests(), "\n")
	for _, want := range []string{
		"GET /api/onnx/catalog/models?q=amy+low&task=tts ",
		"GET /api/onnx/catalog/files?name=Xenova%2Fwhisper-tiny.en ",
		"POST /api/onnx/catalog/refresh ",
		"GET /api/onnx/catalog/models%3Fq=x ",
	} {
		if !strings.Contains(seen, want) {
			t.Errorf("the core did not get %q:\n%s", want, seen)
		}
	}
}

func TestOnnxCatalogTiers(t *testing.T) {
	var local, priv bool
	for _, c := range registeredClaims() {
		for _, p := range c.LocalOnly {
			local = local || p == "POST /api/go-data/onnx/catalog/refresh"
		}
		for _, p := range c.Privileged {
			priv = priv || strings.Contains(p, "onnx/catalog")
		}
	}
	if !local || priv {
		t.Errorf("refresh is local-only (it makes the server ask GitHub and Hugging Face), the reads are not restricted: local=%v privileged=%v", local, priv)
	}
}

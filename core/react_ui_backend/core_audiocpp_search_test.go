package react_ui_backend

import (
	"encoding/json"
	"io"
	"net/http/httptest"
	"testing"
)

// The searcher answers on the main server's port, same origin, with no platform installed.
func TestAudioCppSearchRoutes(t *testing.T) {
	h, err := NewHandler(Config{Root: exportFixture(t), Port: testPort, Routes: routes(t, "core-audiocpp-search")})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	get := func(path string, want int, v any) {
		t.Helper()
		r := request(t, "GET", srv.URL+path, nil, nil)
		b, _ := io.ReadAll(r.Body)
		r.Body.Close()
		if r.StatusCode != want {
			t.Fatalf("GET %s: %d, want %d: %.200s", path, r.StatusCode, want, b)
		}
		if v != nil {
			if err := json.Unmarshal(b, v); err != nil {
				t.Fatalf("GET %s: %v", path, err)
			}
		}
		if r.Header.Get("Access-Control-Allow-Origin") != "" {
			t.Errorf("GET %s: the merged route is same-origin and sends no CORS header", path)
		}
	}
	var list struct {
		Total int `json:"total"`
		Items []struct {
			Family string `json:"family"`
		} `json:"items"`
	}
	get("/api/go-data/audiocpp-search/models?q=piper&task=tts&no_tag=broken&limit=5", 200, &list)
	if list.Total == 0 || len(list.Items) == 0 {
		t.Errorf("no piper: %+v", list)
	}
	var fc struct {
		Families int `json:"families"`
		Packages int `json:"packages"`
	}
	get("/api/go-data/audiocpp-search/facets", 200, &fc)
	if fc.Families < 100 || fc.Packages < 400 {
		t.Errorf("facets: %+v", fc)
	}
	get("/api/go-data/audiocpp-search/models/zonos3", 200, nil)
	get("/api/go-data/audiocpp-search/models/no-such-family", 404, nil)
}

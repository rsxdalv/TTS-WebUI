package audiocpp

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"testing"
)

// fakeSeedVC is what audio.cpp's Seed-VC session does (src/models/seed_vc/session.cpp): it
// keeps the route of its first request until it is unloaded, and runs v1_svc only as task svc.
type fakeSeedVC struct {
	mu     sync.Mutex
	routes map[string]string
}

func (f *fakeSeedVC) prepare(w http.ResponseWriter, id, task string, opts map[string]any) bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	route, _ := opts["route"].(string)
	if route == "" {
		if route = "v2_vc"; task == "svc" {
			route = "v1_svc"
		}
	}
	refused := ""
	switch {
	case (route == "v1_svc") != (task == "svc"):
		refused = "Seed-VC " + route + " request requires another session"
	case f.routes[id] != "" && f.routes[id] != route:
		refused = "Seed-VC session is already prepared for route " + f.routes[id] + " and cannot prepare route " + route
	}
	if refused != "" {
		w.WriteHeader(http.StatusInternalServerError)
		fmt.Fprintf(w, `{"error":{"message":%q}}`, refused)
		return false
	}
	f.routes[id] = route
	return true
}

func (f *fakeSeedVC) unload(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ModelIDs []string `json:"model_ids"`
	}
	raw, _ := io.ReadAll(r.Body)
	_ = json.Unmarshal(raw, &req)
	f.mu.Lock()
	defer f.mu.Unlock()
	for _, id := range req.ModelIDs {
		delete(f.routes, id)
	}
	fmt.Fprint(w, `{"unloaded":[],"not_found":[]}`)
}

func seedVCModel() Model {
	m := vcModel()
	m.Family = "seed_vc"
	m.Options = append(m.Options, Option{Name: "route", Type: "enum", Values: []string{"v2_vc", "v1_svc", "v1_whisper_bigvgan_vc", "v1_xlsr_hift_vc"}})
	return m
}

func TestSeedVCRunsEveryRouteOneAfterAnother(t *testing.T) {
	s, _ := serverFixtureFor(t, "", seedVCModel())
	// "" is a request that names no route. Repeats and every change, to and from singing.
	for i, route := range []string{"", "v2_vc", "v1_whisper_bigvgan_vc", "v1_xlsr_hift_vc", "v1_svc", "v1_svc", "v2_vc", ""} {
		opts := map[string]any{}
		if route != "" {
			opts["route"] = route
		}
		out, err := s.Process(context.Background(), ProcessRequest{Model: "fakevc", Audio: tone(16000, 1, 0.2).bytes(), Reference: refWAV, Options: opts})
		if err != nil {
			t.Fatalf("run %d, route %q: %v", i, route, err)
		}
		if out.Model.ID != "fakevc" {
			t.Errorf("run %d is saved as %q", i, out.Model.ID)
		}
	}
	// A restarted server has nothing loaded: what was recorded for the old one is dropped.
	s.Stop()
	processOK(t, s, ProcessRequest{Model: "fakevc", Audio: tone(16000, 1, 0.2).bytes(), Reference: refWAV, Options: map[string]any{"route": "v1_xlsr_hift_vc"}})
	if len(s.routes) != 1 || s.routes["fakevc"] != "v1_xlsr_hift_vc" {
		t.Errorf("routes = %v", s.routes)
	}
}

func TestTheServerConfigGivesSeedVCASingingEntry(t *testing.T) {
	s, _ := serverFixtureFor(t, "", seedVCModel())
	other := vcModel()
	other.ID = "plain"
	conf, err := s.platform().config([]Model{seedVCModel(), other}, 1234)
	if err != nil {
		t.Fatal(err)
	}
	var got struct {
		Models []struct{ ID, Task, Path string }
	}
	if err := json.Unmarshal(conf, &got); err != nil {
		t.Fatal(err)
	}
	var entries []string
	for _, m := range got.Models {
		entries = append(entries, m.ID+":"+m.Task)
	}
	if want := "fakevc:vc,fakevc-svc:svc,plain:vc"; strings.Join(entries, ",") != want || got.Models[0].Path != got.Models[1].Path {
		t.Errorf("entries = %v (%+v), want %s", entries, got.Models, want)
	}
}

package audiocpp

// Seed-VC has two rules of its own (audio.cpp v0.9.9, src/models/seed_vc/session.cpp, both seen
// on a real run):
//
//   - Its session loads the weights of the first request's route and refuses every other route
//     ("already prepared for route v2_vc ...") until the model is unloaded, so a change of
//     route unloads it first (POST /v1/tasks/unload_models; the next run loads it again).
//   - v1_svc (singing) runs only in a session whose task is "svc", the other routes only in
//     "vc", so the server config gets a second entry for it.

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
)

const (
	seedVCFamily = "seed_vc"
	// The route a "vc" session takes when a request names none.
	seedVCDefaultRoute = "v2_vc"
	seedVCSingingRoute = "v1_svc"
)

// singingID is the id of Seed-VC's "svc" entry in the server config.
func (m Model) singingID() string { return m.ID + "-svc" }

// seedVCRun is the server entry a Seed-VC request goes to and the route it will load there.
// For any other model it is the model's own id and no route.
func (m Model) seedVCRun(opts map[string]any) (id, route string) {
	if m.Family != seedVCFamily {
		return m.ID, ""
	}
	route, _ = opts["route"].(string)
	switch route {
	case seedVCSingingRoute:
		return m.singingID(), route
	case "":
		return m.ID, seedVCDefaultRoute
	}
	return m.ID, route
}

// useRoute unloads a server entry that holds another route than the next run needs. The route
// is recorded before the run: a run that fails may still have loaded it.
func (s *Server) useRoute(ctx context.Context, base, id, route string) error {
	s.mu.Lock()
	had := s.routes[id]
	s.mu.Unlock()
	if had != "" && had != route {
		if err := s.unload(ctx, base, id); err != nil {
			return fmt.Errorf("unloading %s to change its route: %w", id, err)
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.routes == nil {
		s.routes = map[string]string{}
	}
	s.routes[id] = route
	return nil
}

// unload frees one model of the running server; a model that is not loaded is skipped.
func (s *Server) unload(ctx context.Context, base, id string) error {
	body, _ := json.Marshal(map[string]any{"model_ids": []string{id}})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, base+"/v1/tasks/unload_models", bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := s.client().Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return fmt.Errorf("the audio.cpp server answered HTTP %d: %s", resp.StatusCode, serverMessage(b))
	}
	return nil
}

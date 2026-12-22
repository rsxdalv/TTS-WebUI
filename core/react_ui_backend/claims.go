// Package react_ui_backend is the Go server for the React UI. The router mounts
// it at / on the public port (7770); it listens on its own port 3000 only with
// TTS_FRONT_IN_ROUTER=0. It serves the static export (frontend/out, built by Vite) and answers the API
// routes claimed by the files in this package. See
// documentation/core-rewrite/CONTRACTS.md, sections 4 to 7 and 10.
package react_ui_backend

import (
	"bufio"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"

	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend/gradio"
)

// Deps is what a claimed route receives.
type Deps struct {
	// Root is the absolute install root.
	Root string
	// GradioAuth is user:password for Gradio, or empty.
	GradioAuth string
	// Core reaches the launcher control API; may be nil or not set yet.
	Core *Core
	// Files is how Gradio's result files reach the browser: disk (the default),
	// proxy or router. See gradio/gradio_file_modes.go.
	Files *gradio.FileModeSetting
	// Lookup reads a setting: the process environment, then the env files.
	Lookup func(string) string
	// Privileged and ControlPort are what the server was started with
	// (Config.Privileged, Config.ControlPort).
	Privileged  PrivilegedMode
	ControlPort int
}

// Claim is an API route answered by Go.
type Claim struct {
	// Switch is the name used in TTS_GO_ROUTES.
	Switch string
	// Patterns are net/http ServeMux patterns.
	Patterns []string
	// Privileged is the subset of Patterns that installs or removes software,
	// starts or stops extension processes, or changes who can reach the app. They
	// answer on the control port; on the normal port they are refused while
	// "block privileged actions on the normal port" is on (the default), and
	// otherwise only a client on this computer gets them (privileged.go).
	Privileged []string
	// LocalOnly is the subset of Patterns that changes this machine in a lesser
	// way (where files go, keys and endpoints, deleting or opening files, model
	// downloads, the folder picker). They answer a client on this computer on
	// either port, and anyone on the control port.
	LocalOnly []string
	// NormalOnly is the subset of Patterns that runs code of someone else's in the
	// page (add-on modules): the control port refuses them while "block add-on
	// modules on the control port" is on (the default), because a script on the
	// control origin could use the privileged API. The normal port serves them.
	NormalOnly []string
	// Handler builds the route's handler.
	Handler func(Deps) http.Handler
}

var (
	claimsMu sync.Mutex
	claims   []Claim
)

// RegisterClaim adds a route. Call it from init() in the route's own file.
func RegisterClaim(c Claim) {
	if c.Switch == "" || len(c.Patterns) == 0 || c.Handler == nil {
		panic("react_ui_backend: a claim needs a switch, patterns and a handler")
	}
	for _, list := range [][]string{c.Privileged, c.LocalOnly, c.NormalOnly} {
		for _, p := range list {
			if !slices.Contains(c.Patterns, p) {
				panic("react_ui_backend: " + c.Switch + " restricts " + p + " but does not serve it")
			}
		}
	}
	for _, p := range c.Privileged {
		if slices.Contains(c.LocalOnly, p) {
			panic("react_ui_backend: " + c.Switch + " lists " + p + " in both tiers")
		}
	}
	claimsMu.Lock()
	defer claimsMu.Unlock()
	for _, existing := range claims {
		if existing.Switch == c.Switch {
			panic("react_ui_backend: duplicate claim " + c.Switch)
		}
	}
	claims = append(claims, c)
}

// registeredClaims returns the registered claims sorted by switch name.
func registeredClaims() []Claim {
	claimsMu.Lock()
	defer claimsMu.Unlock()
	out := slices.Clone(claims)
	slices.SortFunc(out, func(a, b Claim) int { return strings.Compare(a.Switch, b.Switch) })
	return out
}

// ClaimNames returns the switch names of all registered claims, for checking
// TTS_GO_ROUTES before anything starts.
func ClaimNames() []string { return claimNames() }

// claimNames returns the switch names of all registered claims.
func claimNames() []string {
	var names []string
	for _, c := range registeredClaims() {
		names = append(names, c.Switch)
	}
	return names
}

// newDeps resolves the settings claimed routes share.
func newDeps(root string) Deps {
	lookup := envLookup(root)
	return Deps{
		Root:       root,
		GradioAuth: lookup("GRADIO_AUTH"),
		Lookup:     lookup,
	}
}

// envLookup reads a setting from the process environment first, then from the
// react-ui env files (an install from the Next.js days may still have them), in
// this order: .env.production.local, .env.local, .env.production, .env.
func envLookup(root string) func(string) string {
	files := []string{".env.production.local", ".env.local", ".env.production", ".env"}
	values := map[string]string{}
	for _, name := range files {
		for k, v := range readEnvFile(filepath.Join(root, "frontend", name)) {
			if _, seen := values[k]; !seen {
				values[k] = v
			}
		}
	}
	return func(name string) string {
		if v, ok := os.LookupEnv(name); ok {
			return v
		}
		return values[name]
	}
}

// readEnvFile parses KEY=VALUE lines. A missing file has no values.
func readEnvFile(path string) map[string]string {
	values := map[string]string{}
	f, err := os.Open(path)
	if err != nil {
		return values
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		line = strings.TrimPrefix(line, "export ")
		key, value, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		value = strings.TrimSpace(value)
		if len(value) >= 2 && (value[0] == '"' || value[0] == '\'') && value[len(value)-1] == value[0] {
			value = value[1 : len(value)-1]
		} else if i := strings.Index(value, " #"); i >= 0 {
			value = strings.TrimSpace(value[:i])
		}
		values[strings.TrimSpace(key)] = value
	}
	return values
}

// claimPrefix returns the path of a {name...} pattern without its trailing
// slash, or "" for any other pattern.
func claimPrefix(pattern string) (string, error) {
	path := pattern
	if _, after, ok := strings.Cut(pattern, " "); ok {
		path = strings.TrimSpace(after)
	}
	if !strings.HasPrefix(path, "/") {
		return "", fmt.Errorf("claim pattern %q must start with a method or a path", pattern)
	}
	i := strings.LastIndex(path, "/{")
	if i < 0 || !strings.HasSuffix(path, "...}") {
		return "", nil
	}
	return path[:i], nil
}

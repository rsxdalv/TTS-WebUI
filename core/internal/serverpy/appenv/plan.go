package appenv

import (
	"fmt"
	"runtime"
	"strconv"
	"strings"
)

// DockerPublicPort is the front door under --docker, whatever config.json says;
// the host is then 0.0.0.0.
const DockerPublicPort = 7770

// PublicPortFor is the port the front door (the router) listens on when
// config.json says configPort: --docker moves it to DockerPublicPort. The
// launcher uses it to tell the supervisor the port before [Plan] runs.
func PublicPortFor(configPort int, f Flags) int {
	if f.Docker {
		return DockerPublicPort
	}
	return configPort
}

const (
	treeBackendPort = 7767 // Gradio's port behind the proxy tree
	defaultTreePort = 7769 // the proxy tree's default GRADIO_TREE_PORT
	defaultReact    = 3000
)

// PortPlan is the host and ports the app uses. The public port is server_port on
// server_name; with --docker it is 0.0.0.0:7770 whatever config.json says.
//
// Only Host and PublicPort are used outside this package's tests. The rest
// reproduces what the removed server.py computed for Gradio and its proxy tree,
// neither of which runs any more.
//
// REACT_UI_PORT here comes from the environment given to [Plan], but the
// launcher takes the UI port from its own environment only, so that line in .env
// or .env.user does not move the UI.
type PortPlan struct {
	PublicPort int    // port the user connects to (the router)
	GradioPort int    // port Gradio bound
	Host       string // server_name; the router binds it
	ReactPort  int    // REACT_UI_PORT
	Share      bool
	InBrowser  bool // server.py's in_browser: open tabs after launch
	NoReact    bool
	// TreeProxy: a proxy sat ahead of Gradio (GRADIO_TREE_URL is ""), i.e. no
	// --no-tree-proxy, or --docker.
	TreeProxy bool
	// TreePort is the port of the proxy tree. server.py started it even with
	// --no-tree-proxy; then it is GRADIO_TREE_PORT or 7769.
	TreePort int
	// GradioInBrowser is the inbrowser value handed to Gradio's launch().
	GradioInBrowser bool
	// BrowserURLs are the pages server.py opened when InBrowser was set.
	BrowserURLs []string
	Auth        Auth

	env []string
}

// Env is the environment the removed server.py set in this mode, as NAME=value.
func (p PortPlan) Env() []string { return append([]string(nil), p.env...) }

// String is safe to log (the auth password is redacted).
func (p PortPlan) String() string {
	return fmt.Sprintf("public=%d gradio=%d host=%s react=%d(no-react=%v) share=%v tree=%v/%d %s",
		p.PublicPort, p.GradioPort, p.Host, p.ReactPort, p.NoReact, p.Share, p.TreeProxy, p.TreePort, p.Auth)
}

// Plan computes the plan from root/config.json, the merged environment
// (from [LoadEnv]) and the flags.
func Plan(root string, env []string, f Flags) (PortPlan, error) {
	cfg, err := LoadConfig(root)
	if err != nil {
		return PortPlan{}, err
	}
	return PlanFor(cfg, env, f)
}

// PlanFor is Plan with the config already loaded.
func PlanFor(cfg Config, env []string, f Flags) (PortPlan, error) {
	fold := runtime.GOOS == "windows"
	p := PortPlan{
		Host:            cfg.Host,
		Share:           f.Share || cfg.Share,
		InBrowser:       cfg.InBrowser,
		NoReact:         f.NoReact,
		GradioPort:      cfg.Port,
		PublicPort:      cfg.Port,
		GradioInBrowser: cfg.InBrowser,
		Auth:            cfg.Auth,
		TreeProxy:       !f.NoTreeProxy || f.Docker,
	}

	p.ReactPort = defaultReact
	if v, ok := lookupEnv(env, "REACT_UI_PORT", fold); ok {
		n, err := strconv.Atoi(strings.TrimSpace(v))
		if err != nil || n < 1 || n > 65535 {
			if !f.NoReact {
				return PortPlan{}, fmt.Errorf("REACT_UI_PORT=%q is not a port", v)
			}
			n = 0
		}
		p.ReactPort = n
	}

	treeEnv := false // GRADIO_TREE_PORT/URL set by python
	treePortEnv := ""
	// Same order as start_gradio_server.
	if !f.NoTreeProxy {
		treeEnv = true
		treePortEnv = strconv.Itoa(cfg.Port)
		p.GradioPort = treeBackendPort
		p.GradioInBrowser = false
	}
	if f.Docker {
		p.Host = "0.0.0.0"
		p.GradioPort = treeBackendPort
		treeEnv = true
		treePortEnv = strconv.Itoa(DockerPublicPort)
	}

	switch {
	case treeEnv:
		p.TreePort, _ = strconv.Atoi(treePortEnv)
		p.PublicPort = p.TreePort
	default: // --no-tree-proxy only: gradio is the front door, the tree is a side process
		p.TreePort = defaultTreePort
		if v, ok := lookupEnv(env, "GRADIO_TREE_PORT", fold); ok {
			n, err := strconv.Atoi(strings.TrimSpace(v))
			if err != nil {
				return PortPlan{}, fmt.Errorf("GRADIO_TREE_PORT=%q is not an integer", v)
			}
			p.TreePort = n
		}
		p.PublicPort = p.GradioPort
	}

	if p.InBrowser {
		if !f.NoTreeProxy {
			p.BrowserURLs = append(p.BrowserURLs, fmt.Sprintf("http://localhost:%s", treePortEnv))
		} else {
			p.BrowserURLs = append(p.BrowserURLs, fmt.Sprintf("http://localhost:%d", p.GradioPort))
		}
		if !f.NoReact {
			p.BrowserURLs = append(p.BrowserURLs, fmt.Sprintf("http://localhost:%d", p.ReactPort))
		}
	}

	if treeEnv {
		p.env = append(p.env, "GRADIO_TREE_PORT="+treePortEnv, "GRADIO_TREE_URL=")
	}
	p.env = append(p.env,
		"TTS_GRADIO_PORT="+strconv.Itoa(p.GradioPort),
		"TTS_GRADIO_HOST="+p.Host)
	return p, nil
}

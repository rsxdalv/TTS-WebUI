package hfcache

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

// CacheDir is where huggingface_hub would put the hub cache for this
// environment (env is NAME=value pairs, the last one wins), in its order:
// HF_HUB_CACHE, HUGGINGFACE_HUB_CACHE (the older name), then
// $HF_HOME/hub, where HF_HOME defaults to $XDG_CACHE_HOME/huggingface and then
// ~/.cache/huggingface. "~" and $VAR / ${VAR} are expanded; a relative path
// is relative to root, the folder the app runs in. An empty variable counts as
// not set (the .env the app writes comments an empty setting out).
func CacheDir(env []string, root string) string {
	e := cacheEnv(env)
	var dir string
	switch {
	case e.get("HF_HUB_CACHE") != "":
		dir = e.expand(e.get("HF_HUB_CACHE"))
	case e.get("HUGGINGFACE_HUB_CACHE") != "":
		dir = e.expand(e.get("HUGGINGFACE_HUB_CACHE"))
	default:
		hfHome := e.expand(e.get("HF_HOME"))
		if e.get("HF_HOME") == "" {
			hfHome = e.expand(filepath.Join(e.userCache(), "huggingface"))
		}
		dir = filepath.Join(hfHome, "hub")
	}
	return underRoot(dir, root)
}

// envRules reads cache variables the same way for every cache: an empty one
// counts as not set, and "~", $VAR and ${VAR} are expanded.
type envRules struct {
	vars map[string]string
	home string
}

func cacheEnv(env []string) envRules {
	vars := map[string]string{}
	for _, kv := range env {
		k, v, ok := strings.Cut(kv, "=")
		if !ok || k == "" {
			continue
		}
		if runtime.GOOS == "windows" {
			k = strings.ToUpper(k)
		}
		vars[k] = v
	}
	e := envRules{vars: vars}
	e.home, _ = os.UserHomeDir()
	if h := e.get("HOME"); h != "" && runtime.GOOS != "windows" {
		e.home = h
	}
	return e
}

func (e envRules) get(k string) string { return strings.TrimSpace(e.vars[k]) }

func (e envRules) expand(p string) string {
	if p == "~" || strings.HasPrefix(p, "~/") || strings.HasPrefix(p, `~\`) {
		p = filepath.Join(e.home, p[1:])
	}
	return os.Expand(p, func(name string) string {
		if v, ok := e.vars[name]; ok {
			return v
		}
		return "$" + name
	})
}

// userCache is $XDG_CACHE_HOME, else ~/.cache.
func (e envRules) userCache() string {
	if x := e.get("XDG_CACHE_HOME"); x != "" {
		return x
	}
	return filepath.Join(e.home, ".cache")
}

// underRoot makes a relative folder one below root, the folder the app runs in.
func underRoot(dir, root string) string {
	if !filepath.IsAbs(dir) {
		dir = filepath.Join(root, dir)
	}
	return filepath.Clean(dir)
}

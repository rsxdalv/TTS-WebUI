package react_ui_backend

// The version beside the app's title.
//
//	GET /api/go-data/version -> {label, detail}: "v3.0.1" and a sentence about it
//
// A release binary has its number from the link flags (release-core.yaml: the tag core-v3.0.1 links "3.0.1"). A build
// from source has none ("dev", or "main" in the full-repo zip), so it says how many commits it is past the last core-v
// tag ("v3.0.0+20") when git and the tags are there to tell, and its commit ("dev 63c9adb3") when they are not.

import (
	"context"
	"net/http"
	"os/exec"
	"regexp"
	"runtime/debug"
	"strings"
	"sync"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/version"
)

func init() {
	RegisterClaim(Claim{
		Switch:   "go-version",
		Patterns: []string{"GET /api/go-data/version"},
		Handler:  func(d Deps) http.Handler { return newVersion(d.Root) },
	})
}

type appVersion struct {
	Label  string `json:"label"`
	Detail string `json:"detail"`
}

func newVersion(root string) http.Handler {
	// a running program does not change its version: git is asked once
	get := sync.OnceValue(func() appVersion {
		return versionOf(version.Version, buildCommit(), func(commit string) string { return gitDescribe(root, commit) })
	})
	return http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		writeJSONStatus(w, http.StatusOK, get())
	})
}

var (
	releaseVersionRE = regexp.MustCompile(`^(?:core-)?v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?)$`)
	describeRE       = regexp.MustCompile(`^core-v(\d+\.\d+\.\d+)-(\d+)-g[0-9a-f]+$`)
	commitRE         = regexp.MustCompile(`^[0-9a-f]{7,64}$`)
)

// versionOf names a build from its linked version and its commit ("" = unknown). describe is git's
// `describe --long` of that commit against the core-v tags, "" when it cannot be had.
func versionOf(linked, commit string, describe func(commit string) string) appVersion {
	short := commit
	if len(short) > 8 {
		short = short[:8]
	}
	at := ""
	if short != "" {
		at = " (commit " + short + ")"
	}
	if m := releaseVersionRE.FindStringSubmatch(linked); m != nil {
		return appVersion{"v" + m[1], "Release " + m[1] + at}
	}
	if commit != "" {
		if m := describeRE.FindStringSubmatch(describe(commit)); m != nil {
			if m[2] == "0" {
				return appVersion{"v" + m[1], "Built from source at v" + m[1] + at}
			}
			return appVersion{"v" + m[1] + "+" + m[2], "Built from source, " + m[2] + " commits after v" + m[1] + at}
		}
	}
	label := linked
	if label == "" {
		label = "dev"
	}
	if short != "" {
		label += " " + short
	}
	return appVersion{label, "Built from source, not a release" + at}
}

// buildCommit is the commit the program was built from: linked in by CI, else what `go build` recorded.
func buildCommit() string {
	if commitRE.MatchString(version.Commit) {
		return version.Commit
	}
	if info, ok := debug.ReadBuildInfo(); ok {
		for _, s := range info.Settings {
			if s.Key == "vcs.revision" && commitRE.MatchString(s.Value) {
				return s.Value
			}
		}
	}
	return ""
}

func gitDescribe(root, commit string) string {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, "git", "-C", root, "describe", "--tags", "--long", "--match", "core-v*", commit).Output()
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(out))
}

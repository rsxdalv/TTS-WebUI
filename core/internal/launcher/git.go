package launcher

import (
	"context"
	"fmt"
	"os/exec"
	"strings"
)

// gitRunner executes a git subcommand in dir and returns trimmed stdout.
// Infrastructure errors (not-found, timeout) are returned in err.
// A non-zero git exit code is treated as an error.
type gitRunner func(ctx context.Context, dir string, args ...string) (string, error)

// defaultGitRunner is the production git runner.
func defaultGitRunner(ctx context.Context, dir string, args ...string) (string, error) {
	cmd := exec.CommandContext(ctx, "git", args...)
	cmd.Dir = dir
	out, err := cmd.Output()
	if err != nil {
		return "", fmt.Errorf("git %v: %w", args, err)
	}
	return strings.TrimSpace(string(out)), nil
}

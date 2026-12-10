package mcp

// Hints and progress for the tools that make something.
//
// Hints: a tool with no annotations is, by the MCP default, destructive and open-world, so a
// client asks the user before every call. Every tool here talks only to this app and changes
// nothing that exists, so they say so.
//
// Progress: a model run can take minutes (a CPU, or an engine's first download), and most clients
// give up on a call after about a minute unless the server reports progress. When the caller
// asked for progress (it sent a progress token) a heartbeat is sent while the run lasts. The
// engines report no real progress, so the heartbeat carries elapsed seconds and no total.

import (
	"context"
	"fmt"
	"time"

	sdk "github.com/modelcontextprotocol/go-sdk/mcp"
)

// progressEvery is the heartbeat interval (a variable for the tests). It is well under the usual
// 60 second client timeout.
var progressEvery = 10 * time.Second

func boolp(b bool) *bool { return &b }

// readOnlyHints marks a tool that only reads from this app.
func readOnlyHints() *sdk.ToolAnnotations {
	return &sdk.ToolAnnotations{ReadOnlyHint: true, OpenWorldHint: boolp(false)}
}

// generateHints marks a tool that makes new audio or text and deletes or overwrites nothing.
func generateHints() *sdk.ToolAnnotations {
	return &sdk.ToolAnnotations{DestructiveHint: boolp(false), OpenWorldHint: boolp(false)}
}

// heartbeat reports elapsed time to a caller that asked for progress, until stop is called.
// It is a no-op for a caller that did not. stop waits for the sender, so no notification is
// sent after the tool's answer.
func heartbeat(ctx context.Context, req *sdk.CallToolRequest, what string) (stop func()) {
	if req == nil || req.Params == nil || req.Session == nil {
		return func() {}
	}
	token := req.Params.GetProgressToken()
	if token == nil {
		return func() {}
	}
	ctx, cancel := context.WithCancel(ctx)
	done := make(chan struct{})
	go func() {
		defer close(done)
		tick := time.NewTicker(progressEvery)
		defer tick.Stop()
		start := time.Now()
		for {
			select {
			case <-ctx.Done():
				return
			case <-tick.C:
				secs := time.Since(start).Seconds()
				_ = req.Session.NotifyProgress(ctx, &sdk.ProgressNotificationParams{
					ProgressToken: token,
					Progress:      secs,
					Message:       fmt.Sprintf("%s: still working, %.0f s", what, secs),
				})
			}
		}
	}()
	return func() { cancel(); <-done }
}

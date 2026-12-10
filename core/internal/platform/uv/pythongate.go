package uv

import (
	"context"
	"errors"
	"sync"
)

// pythonGate lets a task that needs the platform's Python (unpacking a .tar.xz tool,
// see extractTarXZ) wait for the task that installs it. Install fetches Python and
// the tools at the same time, and the downloads really are independent; only that
// one unpack is not. The gate travels in the context, so installTools and
// fetchTool keep their signatures, and a run with no gate (Create: the Python is
// already there) does not wait.
type pythonGate struct {
	once sync.Once
	done chan struct{}
	err  error
}

type pythonGateKey struct{}

// withPythonGate returns ctx carrying a new gate. The task that installs Python
// must call finish, whatever happens.
func withPythonGate(ctx context.Context) (context.Context, *pythonGate) {
	g := &pythonGate{done: make(chan struct{})}
	return context.WithValue(ctx, pythonGateKey{}, g), g
}

// finish opens the gate: err is nil when Python is installed. Only the first call counts.
func (g *pythonGate) finish(err error) {
	g.once.Do(func() {
		g.err = err
		close(g.done)
	})
}

// waitForPython returns when the Python of this run is installed, with the error
// of its install if that failed, or with ctx's error. With no gate it returns at once.
func waitForPython(ctx context.Context) error {
	g, ok := ctx.Value(pythonGateKey{}).(*pythonGate)
	if !ok {
		return nil
	}
	select {
	case <-g.done:
		if g.err != nil {
			return errors.New("Python did not install: " + g.err.Error())
		}
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

package platform

import (
	"bufio"
	"context"
	"io"
	"os/exec"
	"strings"
	"time"
)

// RunStats is what a finished command cost.
type RunStats struct {
	Wall      time.Duration // from start to exit
	PeakMemKB int64         // the child's peak resident set; 0 where the system does not say (Windows)
}

// Run runs c and passes each output line (stdout and stderr merged, blanks
// dropped) to emit. It returns the command's exit error.
func Run(ctx context.Context, c Command, emit Emit) error {
	_, err := RunMeasured(ctx, c, emit)
	return err
}

// RunMeasured is Run that also reports how long the command ran and, on Linux,
// its peak memory.
func RunMeasured(ctx context.Context, c Command, emit Emit) (RunStats, error) {
	cmd := exec.CommandContext(ctx, c.Program, c.Args...)
	cmd.Dir = c.Dir
	if c.Env != nil {
		cmd.Env = c.Env
	}
	pr, pw := io.Pipe()
	cmd.Stdout, cmd.Stderr = pw, pw
	began := time.Now()
	if err := cmd.Start(); err != nil {
		return RunStats{}, err
	}
	done := make(chan RunStats, 1)
	go func() {
		err := cmd.Wait()
		done <- RunStats{Wall: time.Since(began), PeakMemKB: peakMemKB(cmd.ProcessState)}
		pw.CloseWithError(err)
	}()
	sc := bufio.NewScanner(pr)
	sc.Buffer(make([]byte, 64<<10), 1<<20)
	sc.Split(splitLines)
	for sc.Scan() {
		if l := strings.TrimSpace(sc.Text()); l != "" {
			emit(l)
		}
	}
	err := sc.Err() // the command's exit error, passed through CloseWithError
	return <-done, err
}

// splitLines splits on \n and \r, like universal_newlines (pip's progress
// bars use \r).
func splitLines(data []byte, atEOF bool) (int, []byte, error) {
	for i, c := range data {
		if c == '\n' || c == '\r' {
			return i + 1, data[:i], nil
		}
	}
	if atEOF && len(data) > 0 {
		return len(data), data, nil
	}
	return 0, nil, nil
}

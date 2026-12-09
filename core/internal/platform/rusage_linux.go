//go:build linux

package platform

import (
	"os"
	"syscall"
)

// peakMemKB is the child's peak resident set in KB (Linux reports Maxrss in KB).
func peakMemKB(ps *os.ProcessState) int64 {
	if ps == nil {
		return 0
	}
	if ru, ok := ps.SysUsage().(*syscall.Rusage); ok && ru != nil {
		return int64(ru.Maxrss)
	}
	return 0
}

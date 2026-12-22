//go:build !linux

package platform

import "os"

// peakMemKB is 0 where the system does not report the child's peak memory.
func peakMemKB(*os.ProcessState) int64 { return 0 }

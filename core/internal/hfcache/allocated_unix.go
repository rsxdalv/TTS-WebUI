//go:build unix

package hfcache

import (
	"os"
	"syscall"
)

// allocated is what the file takes on disk, which leaves out the holes of a sparse file.
func allocated(fi os.FileInfo) (int64, bool) {
	st, ok := fi.Sys().(*syscall.Stat_t)
	if !ok {
		return 0, false
	}
	return int64(st.Blocks) * 512, true
}

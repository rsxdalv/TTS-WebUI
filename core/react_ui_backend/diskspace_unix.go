//go:build !windows

package react_ui_backend

import "golang.org/x/sys/unix"

// diskSpace is the free and total space of the volume that holds dir.
func diskSpace(dir string) (free, total uint64, ok bool) {
	var s unix.Statfs_t
	if unix.Statfs(dir, &s) != nil {
		return 0, 0, false
	}
	return uint64(s.Bavail) * uint64(s.Bsize), uint64(s.Blocks) * uint64(s.Bsize), true
}

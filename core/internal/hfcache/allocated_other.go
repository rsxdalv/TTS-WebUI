//go:build !unix

package hfcache

import "os"

// allocated is not known here (on Windows a file written past its end is allocated whole).
func allocated(os.FileInfo) (int64, bool) { return 0, false }

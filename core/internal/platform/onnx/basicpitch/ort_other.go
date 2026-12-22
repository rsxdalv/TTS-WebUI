//go:build !windows

package basicpitch

import "errors"

// Open is Windows only: calling a shared library from a build without cgo is something
// only Windows gives, and the Linux executable stays static.
func Open(library, model string, threads int) (Model, func(), error) {
	return nil, nil, errors.New("Basic Pitch runs on Windows only in this version")
}

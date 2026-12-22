//go:build !bundled

// Package bundle holds the app's files that a release binary carries: the web
// pages, the Python files and the sample voices, as one zip. mkpayload makes the
// zip and `go build -tags bundled` embeds it. A plain build carries nothing and
// gets the files from the installer zip or a clone, so it needs no Node.
package bundle

// Payload returns the embedded zip, or nil in a plain build.
func Payload() []byte { return nil }

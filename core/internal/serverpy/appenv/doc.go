// Package appenv prepares what the app needs before it starts: it makes the
// output folders, creates a default .env, loads .env and .env.user, reads the
// parts of config.json the launcher needs and picks the host and port. It also
// serves the API that rewrites .env.
//
// It is a port of the removed server.py and dotenv_manager, so several rules
// documented here are Python behaviour kept on purpose.
//
// # Startup order
//
// The launcher (startServerPy in launcher/serverpy.go) calls, with the
// repository root:
//
//  1. [EnsureFolders].
//  2. [EnsureEnv], before anything is loaded.
//  3. [LoadEnvReport]: the warnings are logged, an error stops the start, and
//     the merged environment is what the engines run with.
//  4. [Plan]: the launcher uses only Host and PublicPort of the result.
//
// # Golden file
//
// testdata/golden.json records what the real Python did (3.10.11,
// python-dotenv 1.0.0, Windows), and the tests check the Go port against it. It
// cannot be regenerated: the files testdata/gen_golden.py ran are deleted.
//
// Not verified: case-sensitive (Linux, macOS) loading was never compared with
// real Python; it has hand-written tests only.
package appenv

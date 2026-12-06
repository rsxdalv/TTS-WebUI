package extcatalog

import "github.com/rsxdalv/TTS-WebUI/core/internal/platform/detect"

// noMainEnv is whether this install has no main Python env (the default: engines
// run in their own venvs). Nothing in-process is installed or can be installed.
func (s *Store) noMainEnv() bool {
	return s.opts.Platform != nil && s.opts.Platform.Name() == detect.NoMainName
}

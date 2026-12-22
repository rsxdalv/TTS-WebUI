//go:build bundled

package bundle

import _ "embed"

//go:embed payload.zip
var payload []byte

// Payload returns the embedded zip, or nil in a plain build.
func Payload() []byte { return payload }

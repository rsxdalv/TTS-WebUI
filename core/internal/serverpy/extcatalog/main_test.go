package extcatalog

import (
	"os"
	"testing"
)

// The tests count entries from an empty root: the catalog files embedded in the binary stay out of them, except
// in the tests of catalogdata.go, which clear the switch themselves.
func TestMain(m *testing.M) {
	noEmbeddedByDefault = true
	os.Exit(m.Run())
}

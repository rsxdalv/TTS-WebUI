package react_ui_backend

import (
	"errors"
	"testing"
)

func TestEngineErrorMessage(t *testing.T) {
	tail := []string{"Traceback (most recent call last):", `  File "x.py", line 1`, "ImportError: xformers is not installed", "INFO: done"}
	for _, c := range []struct {
		err  error
		want string
	}{
		{errReject{"Pick a model first"}, "Pick a model first"},
		{errReject{nil}, "ImportError: xformers is not installed"},
		{errReject{"An Unexpected Error Occurred!"}, "ImportError: xformers is not installed"},
		{errors.New("dial tcp: refused"), ""},
	} {
		if got := engineErrorMessage(c.err, tail); got != c.want {
			t.Errorf("engineErrorMessage(%v) = %q, want %q", c.err, got, c.want)
		}
	}
}

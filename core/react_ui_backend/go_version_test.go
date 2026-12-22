package react_ui_backend

import "testing"

func TestVersionOf(t *testing.T) {
	const sha = "63c9adb3f0e1d2c3b4a5968778695a4b3c2d1e0f"
	describes := func(s string) func(string) string { return func(string) string { return s } }
	for _, c := range []struct{ linked, commit, describe, want string }{
		{"3.0.1", sha, "", "v3.0.1"},
		{"core-v3.0.1", sha, "", "v3.0.1"},
		{"dev", sha, "core-v3.0.0-20-g63c9adb3", "v3.0.0+20"},
		{"dev", sha, "core-v3.0.0-0-g63c9adb3", "v3.0.0"},
		{"dev", sha, "", "dev 63c9adb3"},
		{"main", sha, "", "main 63c9adb3"},
		{"dev", "", "core-v3.0.0-20-g63c9adb3", "dev"},
	} {
		if got := versionOf(c.linked, c.commit, describes(c.describe)); got.Label != c.want || got.Detail == "" {
			t.Errorf("versionOf(%q, %q, %q) = %+v, want label %q", c.linked, c.commit, c.describe, got, c.want)
		}
	}
}

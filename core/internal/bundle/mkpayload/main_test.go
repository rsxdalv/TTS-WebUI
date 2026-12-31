package main

import (
	"os"
	"slices"
	"strings"
	"testing"
)

// The release binary and the installer zip carry the same files, and both carry
// extensions.json: without it an install cannot set up any Python engine.
func TestReleasesCarryTheAppList(t *testing.T) {
	if !slices.Contains(tracked, "extensions.json") {
		t.Error("extensions.json is not packed into the release binary")
	}
	b, err := os.ReadFile("../../../../.github/workflows/update-full-repo-zip.yaml")
	if err != nil {
		t.Fatal(err)
	}
	_, after, ok := strings.Cut(string(b), `paths="`)
	list, _, closed := strings.Cut(after, `"`)
	if !ok || !closed {
		t.Fatal(`the installer zip's paths="..." list was not found`)
	}
	zipped := strings.Fields(list)
	for _, p := range tracked {
		// the zip takes frontend/public and frontend/out by name, like the payload
		if !slices.Contains(zipped, p) {
			t.Errorf("%s is in the release binary but not in the installer zip", p)
		}
	}
}

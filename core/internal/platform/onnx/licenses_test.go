package onnx

import (
	"testing"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

func TestFillLicense(t *testing.T) {
	pinned := models[0]
	for _, c := range []struct {
		name            string
		in              modelcatalog.Entry
		license, source string
	}{
		{"pinned model", modelcatalog.Entry{Origin: "sherpa-onnx", URL: pinned.Archive.URL}, "apache-2.0", pinnedSource},
		{"model card of the same name", modelcatalog.Entry{Origin: "sherpa-onnx", Name: "sherpa-onnx-paraformer-zh-2023-03-28.tar.bz2"},
			"mit", "https://huggingface.co/csukuangfj/sherpa-onnx-paraformer-zh-2023-03-28"},
		{"a similar name is not the same", modelcatalog.Entry{Origin: "sherpa-onnx", Name: "sherpa-onnx-paraformer-zh-2099-01-01.tar.bz2"}, "", ""},
		{"a listed license stays", modelcatalog.Entry{Origin: "huggingface", License: "gpl-3.0", URL: pinned.Archive.URL}, "gpl-3.0", ""},
		{"another owner's repo", modelcatalog.Entry{Origin: "huggingface", Name: "sherpa-onnx-paraformer-zh-2023-03-28"}, "", ""},
	} {
		e := c.in
		fillLicense(&e)
		if e.License != c.license || e.LicenseSource != c.source {
			t.Errorf("%s: got %q from %q, want %q from %q", c.name, e.License, e.LicenseSource, c.license, c.source)
		}
	}
}

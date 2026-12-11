package onnx

import "github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"

// fillLicense fills the license of an entry whose source lists none, where the
// app knows it from a real source (Entry.LicenseSource says which). Stub.
func fillLicense(_ *modelcatalog.Entry) {}

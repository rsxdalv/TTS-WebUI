package onnx

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// DefaultModelPrefixes are the places a model can be installed from: the
// sherpa-onnx tts-models release. A model is not described in advance (no entry in
// extensions.json, no pin in Go): the user installs it from the catalog, and what
// was installed is written next to it (entry.json).
var DefaultModelPrefixes = []string{"https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/"}

// maxModelBytes refuses a model whose stated size is larger than this (it is
// unpacked on disk). Only the stated size is checked, not the bytes downloaded or
// unpacked.
const maxModelBytes = 1 << 30

var sha256Re = regexp.MustCompile(`^[0-9a-fA-F]{64}$`)

// ModelSpec is a model to install, as the catalog lists it. The kind and the
// engine are not taken from it: they are worked out from the name (NeedFor).
type ModelSpec struct {
	Name   string // the archive's name: vits-piper-en_US-amy-low.tar.bz2
	URL    string
	SHA256 string // required: an install without a checksum is refused
	Size   int64
}

// checkSpec says whether a model can be installed and what it needs. The spec
// comes from a request and is not trusted: the name must be a bare .tar.bz2 file
// name, the URL exactly an allowed prefix plus that name, a checksum is required,
// the stated size is capped, and a pinned model is not installed a second time.
func (p *Platform) checkSpec(s ModelSpec) (Need, error) {
	switch {
	case s.Name == "" || strings.ContainsAny(s.Name, `/\`) || !strings.HasSuffix(s.Name, ".tar.bz2") || strings.HasPrefix(s.Name, "."):
		return Need{}, invalidf("%q is not the name of a model archive", s.Name)
	case !sha256Re.MatchString(s.SHA256):
		return Need{}, invalidf("%s has no sha256 listed: it is not installed without a checksum", s.Name)
	case s.Size < 0 || s.Size > maxModelBytes:
		return Need{}, invalidf("%s is larger than %d MB", s.Name, maxModelBytes>>20)
	}
	ok := false
	for _, pre := range p.prefixes {
		if s.URL == pre+s.Name {
			ok = true
		}
	}
	if !ok {
		return Need{}, invalidf("%s is not downloaded from a place models are installed from", s.Name)
	}
	n := NeedFor(s.Name)
	if !n.Runnable {
		return n, invalidf("%s: %s", s.Name, n.Reason)
	}
	for _, m := range p.pinned() { // a pinned model is installed on the Extensions page, once
		if m.Archive.URL == s.URL {
			return n, invalidf("%s is a pinned model (%s): install it on the Extensions page", s.Name, m.Package)
		}
	}
	return n, nil
}

// CheckModel is checkSpec for the handler: an error wrapping ErrInvalid is the
// caller's.
func (p *Platform) CheckModel(s ModelSpec) error { _, err := p.checkSpec(s); return err }

// dirFor is the short folder name of a model: the archive's name without "vits-",
// cut to 40 characters (Windows path length). Two names that agree that far share
// a folder, and installing the second replaces the first.
func dirFor(base string) string {
	d := strings.TrimPrefix(base, "vits-")
	if len(d) > 40 {
		d = d[:40]
	}
	return d
}

// InstallModel installs a model from the catalog on demand: the engine it needs
// first when that is not installed, then the archive, checked against the
// catalog's sha256. The files are found in the archive (the kind says which), and
// what was found is written to entry.json last. It can be run again after a
// cancel or a failure.
func (p *Platform) InstallModel(ctx context.Context, s ModelSpec, emit platform.Emit) (Model, bool) {
	fail := func(format string, a ...any) (Model, bool) {
		emit("Failed: " + fmt.Sprintf(format, a...))
		return Model{}, false
	}
	n, err := p.checkSpec(s)
	if err != nil {
		return fail("%v", strings.TrimPrefix(err.Error(), ErrInvalid.Error()+": "))
	}
	e := modelcatalog.ParseName(s.Name)
	base := strings.TrimSuffix(s.Name, ".tar.bz2")
	m := Model{
		Package: PackageFor(s.Name), Dir: dirFor(base), Title: FriendlyTitle(s.Name), Kind: n.Kind, Engine: n.Engine, User: true,
		Archive: Archive{URL: s.URL, SHA256: strings.ToLower(s.SHA256), Size: s.Size},
		Voices:  kinds[n.Kind].voices, Language: e.Language, License: "not listed: read the model card",
	}
	if st := p.engineReady(ctx, m.engine()); !st.Ready {
		emit("This model needs sherpa-onnx " + m.engine() + ", which is not installed: installing it first")
		if err := p.InstallEngine(ctx, m.engine(), emit); err != nil {
			if ctx.Err() != nil {
				emit("Cancelled: sherpa-onnx " + m.engine() + " was not finished (install again to continue)")
			} else {
				emit("Failed to install sherpa-onnx " + m.engine() + ": " + err.Error())
			}
			return Model{}, false
		}
	}
	var layout Layout
	probe := func(dir string) (err error) {
		layout, err = kinds[m.Kind].discover(dir)
		return err
	}
	if err := p.fetch(ctx, emit, m.Title, m.Archive, p.ModelDir(m), probe); err != nil {
		if ctx.Err() != nil {
			emit("Cancelled: " + m.Title + " was not finished (install again to continue)")
		} else {
			emit("Failed to install " + m.Title + ": " + err.Error())
		}
		return Model{}, false
	}
	m.Layout = layout
	b, _ := json.MarshalIndent(manifest{Package: m.Package, Platform: Name, InstalledAt: time.Now().UTC().Format(time.RFC3339), Model: &m}, "", "  ")
	if err := os.WriteFile(p.entryFile(m), b, 0o644); err != nil {
		emit("Failed: " + err.Error())
		return Model{}, false
	}
	emit(m.Title + " is installed")
	return m, true
}

// manifest is entry.json. A pinned model's has no Model (the pin describes it).
type manifest struct {
	Package     string `json:"package"`
	Platform    string `json:"platform"`
	InstalledAt string `json:"installed_at"`
	Model       *Model `json:"model,omitempty"`
}

// UserModels lists the models installed from the catalog, by folder name. A
// folder without a complete entry.json is a failed install and is not listed.
func (p *Platform) UserModels() []Model {
	ents, err := os.ReadDir(p.ModelsDir())
	if err != nil {
		return nil
	}
	var out []Model
	for _, e := range ents {
		if !e.IsDir() {
			continue
		}
		b, err := os.ReadFile(filepath.Join(p.ModelsDir(), e.Name(), platform.EntryFile))
		if err != nil {
			continue
		}
		var mf manifest
		if json.Unmarshal(b, &mf) != nil || mf.Model == nil || mf.Model.Package != mf.Package || !strings.HasPrefix(mf.Package, ModelPrefix) {
			continue
		}
		m := *mf.Model
		// the title is worked out from the archive's name each time, so a model installed
		// before titles were readable gets one too
		if m.Archive.URL != "" {
			m.Title = FriendlyTitle(path.Base(m.Archive.URL))
		}
		if _, ok := kinds[m.Kind]; !ok || m.Dir != e.Name() { // a manifest of another version, or moved by hand
			continue
		}
		out = append(out, m)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Title < out[j].Title })
	return out
}

func (p *Platform) userModel(pkg string) (Model, bool) {
	if !strings.HasPrefix(pkg, ModelPrefix) {
		return Model{}, false
	}
	for _, m := range p.UserModels() {
		if m.Package == pkg {
			return m, true
		}
	}
	return Model{}, false
}

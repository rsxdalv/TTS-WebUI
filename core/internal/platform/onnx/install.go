package onnx

import (
	"context"
	"crypto/sha1"
	"encoding/hex"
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
// sherpa-onnx model releases. A model is not described in advance (no entry in
// extensions.json, no pin in Go): the user installs it from the catalog, and what
// was installed is written next to it (entry.json).
var DefaultModelPrefixes = func() []string {
	var out []string
	for _, r := range modelcatalog.SherpaReleases {
		out = append(out, modelcatalog.ReleaseURL(r.Tag, ""))
	}
	return append(out, modelcatalog.ReleaseURL(modelcatalog.VocoderRelease, ""))
}()

// maxModelBytes refuses a model whose stated size is larger than this (it is
// unpacked on disk). Only the stated size is checked, not the bytes downloaded or
// unpacked.
const maxModelBytes = 2 << 30 // 2 GiB (2147483648)

var sha256Re = regexp.MustCompile(`^[0-9a-fA-F]{64}$`)

// ModelSpec is a model to install, as the catalog lists it. The kind and the
// engine are not taken from it: they are worked out from the release and the name
// (NeedForEntry).
type ModelSpec struct {
	Name   string // the asset's name: vits-piper-en_US-amy-low.tar.bz2
	URL    string
	SHA256 string // required: an install without a checksum is refused
	Size   int64
}

// entry is the spec as a catalog entry: its release is the folder of the URL.
func (s ModelSpec) entry() modelcatalog.Entry {
	return modelcatalog.NewEntry(path.Base(strings.TrimSuffix(s.URL, "/"+s.Name)), s.Name)
}

// Spec is the install spec of a catalog asset by name, with the URL, size and
// sha256 of the platform's own catalog. An install request is built from this, so
// the checksum never comes from the browser.
func (p *Platform) Spec(ctx context.Context, name string) (ModelSpec, error) {
	if p.lookup != nil {
		return p.lookup(ctx, name)
	}
	var tags []string
	for _, r := range modelcatalog.SherpaReleases {
		tags = append(tags, r.Tag)
	}
	tags = append(tags, modelcatalog.VocoderRelease)
	// the committed lists say which release has the name, so only that one is asked;
	// a name they do not have (added upstream since) is looked for in every release
	var first []string
	for _, tag := range tags {
		assets, _, _ := modelcatalog.SnapshotAssets(tag)
		for _, a := range assets {
			if a.Name == name {
				first = append(first, tag)
				break
			}
		}
	}
	if len(first) > 0 {
		tags = first
	}
	for _, tag := range tags {
		src := modelcatalog.SherpaSource(tag)
		src.Token, src.HTTP = os.Getenv("GITHUB_TOKEN"), p.catalogClient()
		snap, err := modelcatalog.New(src, catalogTTL, filepath.Join(p.Dir(), "catalog", "sherpa-onnx-"+tag+".json")).Get(ctx, false)
		if err != nil {
			continue
		}
		for _, e := range snap.Entries {
			if e.Name == name {
				return ModelSpec{Name: e.Name, URL: e.URL, SHA256: e.SHA256, Size: e.Size}, nil
			}
		}
	}
	return ModelSpec{}, invalidf("%q is not in the model catalog", name)
}

// checkSpec says whether a model can be installed and what it needs: the name
// must be a bare .tar.bz2 or .onnx file name, the URL exactly an allowed prefix
// plus that name, a checksum is required, the stated size is capped, and a pinned
// model is not installed a second time.
func (p *Platform) checkSpec(s ModelSpec) (Need, error) {
	switch {
	case s.Name == "" || strings.ContainsAny(s.Name, `/\`) || strings.HasPrefix(s.Name, ".") ||
		!(strings.HasSuffix(s.Name, ".tar.bz2") || strings.HasSuffix(s.Name, ".onnx")):
		return Need{}, invalidf("%q is not the name of a model file", s.Name)
	case !sha256Re.MatchString(s.SHA256):
		return Need{}, invalidf("%s has no sha256 listed: it is not installed without a checksum", s.Name)
	case s.Size < 0 || s.Size > maxModelBytes:
		return Need{}, invalidf("%s is larger than %d GiB", s.Name, maxModelBytes>>30)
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
	n := NeedForEntry(s.entry())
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

// dirFor is the short folder name of a model (Windows path length): the asset's
// name without "sherpa-onnx-" and "vits-", and when that is longer than 40
// characters, its start and a hash of the whole name.
func dirFor(base string) string {
	d := strings.TrimPrefix(strings.TrimPrefix(base, "sherpa-onnx-"), "vits-")
	if len(d) > 40 {
		sum := sha1.Sum([]byte(base))
		d = d[:31] + "-" + hex.EncodeToString(sum[:])[:8]
	}
	return d
}

// InstallModel installs a model from the catalog on demand: the engine it needs
// first when that is not installed, then the asset and what it depends on, each
// checked against its sha256. The files are found in the folder (the kind says
// which), and what was found is written to entry.json last. It can be run again
// after a cancel or a failure.
func (p *Platform) InstallModel(ctx context.Context, s ModelSpec, emit platform.Emit) (Model, bool) {
	fail := func(format string, a ...any) (Model, bool) {
		emit("Failed: " + fmt.Sprintf(format, a...))
		return Model{}, false
	}
	n, err := p.checkSpec(s)
	if err != nil {
		return fail("%v", strings.TrimPrefix(err.Error(), ErrInvalid.Error()+": "))
	}
	e, k := s.entry(), registry[n.Kind]
	base := baseName(s.Name)
	m := Model{
		Package: PackageFor(s.Name), Dir: dirFor(base), Title: FriendlyTitle(s.Name), Kind: n.Kind, Engine: n.Engine, User: true,
		Archive: Archive{URL: s.URL, SHA256: strings.ToLower(s.SHA256), Size: s.Size},
		Voices:  k.Voices, Language: e.Language, License: "not listed: read the model card",
	}
	if old, ok := p.userModel(m.Package); ok { // installed before: the same folder again
		m.Dir = old.Dir
	}
	var deps []ModelSpec
	var needs []Dependency
	if k.Needs != nil {
		needs = k.Needs(e)
	}
	for _, d := range needs {
		spec, err := p.Spec(ctx, d.Name)
		if err != nil || !sha256Re.MatchString(spec.SHA256) {
			return fail("%s needs %s, which is not in the catalog with a checksum", m.Title, d.Name)
		}
		deps = append(deps, spec)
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
	stopped := func(err error) (Model, bool) {
		if ctx.Err() != nil {
			emit("Cancelled: " + m.Title + " was not finished (install again to continue)")
		} else {
			emit("Failed to install " + m.Title + ": " + err.Error())
		}
		return Model{}, false
	}
	var layout Layout
	probe := func(dir string) (err error) {
		layout, err = k.Discover(dir)
		return err
	}
	if err := p.fetch(ctx, emit, m.Title, m.Archive, p.ModelDir(m), probe); err != nil {
		return stopped(err)
	}
	for i, d := range needs {
		spec := deps[i]
		into := filepath.Join(p.ModelDir(m), "deps", d.Role)
		a := Archive{URL: spec.URL, SHA256: spec.SHA256, Size: spec.Size}
		if err := p.fetch(ctx, emit, spec.Name, a, into, func(string) error { return nil }); err != nil {
			return stopped(err)
		}
		layout[d.Role] = path.Join("deps", d.Role)
		if strings.HasSuffix(spec.Name, ".onnx") {
			layout[d.Role] = path.Join("deps", d.Role, spec.Name)
		}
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
		// the title is worked out from the asset's name each time, so a model installed
		// before titles were readable gets one too
		if m.Archive.URL != "" {
			m.Title = FriendlyTitle(path.Base(m.Archive.URL))
		}
		if _, ok := registry[m.Kind]; !ok || m.Dir != e.Name() { // a manifest of another version, or moved by hand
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

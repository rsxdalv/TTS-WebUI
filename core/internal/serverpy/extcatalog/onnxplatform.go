package extcatalog

import (
	"context"
	"net/http"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform"
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx"
)

// onnxWould is what the Extensions page says installing the onnx platform does.
const onnxWould = "install the onnx platform: the sherpa-onnx " + onnx.RuntimeVersion + " runtime (CPU, about 24 MB)"

// installONNX installs the onnx platform.
func (s *Store) installONNX(ctx context.Context, emit func(string)) bool {
	if s.opts.ONNX == nil {
		emit("Failed: the onnx platform cannot be installed here")
		return false
	}
	var log []string
	rec := func(line string) { log = append(log, line); emit(line) }
	err := s.opts.ONNX.Install(ctx, rec)
	if err != nil {
		if ctx.Err() != nil {
			rec("Cancelled: the onnx platform was not finished (install again to continue)")
		} else {
			rec("Failed to install the onnx platform: " + err.Error())
		}
	}
	s.writeLog("onnx-platform-install", "onnx", log)
	return err == nil
}

// isONNX reports whether the entry runs on the onnx platform.
func (s *Store) isONNX(pkg string) bool { return s.opts.ONNX != nil && s.opts.ONNX.IsOnnxEntry(pkg) }

// onnxCreate installs an entry on the onnx platform.
func (s *Store) onnxCreate(ctx context.Context, entry *Obj, emit func(string)) bool {
	var log []string
	rec := func(l string) { log = append(log, l); emit(l) }
	e := platform.Entry{Package: entry.Str("package_name"), Name: entry.Str("name")}
	ok := s.opts.ONNX.Create(ctx, e, rec)
	s.writeLog("onnx-install", e.Package, log)
	return ok
}

// onnxRemove removes an entry from the onnx platform.
func (s *Store) onnxRemove(ctx context.Context, entry *Obj, emit func(string)) bool {
	var log []string
	rec := func(l string) { log = append(log, l); emit(l) }
	e := platform.Entry{Package: entry.Str("package_name"), Name: entry.Str("name")}
	ok := s.opts.ONNX.Remove(ctx, e, rec)
	s.writeLog("onnx-uninstall", e.Package, log)
	return ok
}

// serveONNXPlatform is serveInstall for the platform itself, like serveAudioCpp:
// it is not in the catalog, so it has its own checks, then the same lock and
// stream as any entry. Uninstalling removes the runtime and every model on it, so
// it is refused while an installed entry needs it.
func (s *Store) serveONNXPlatform(w http.ResponseWriter, r *http.Request, op string) {
	if s.opts.ONNX == nil || !s.opts.ONNX.Supported() {
		s.fail(w, invalidf("the onnx platform is not available here (this version pins only Windows x64 builds)"))
		return
	}
	if op != "install" && op != "uninstall" {
		s.fail(w, invalidf("the onnx platform has no %s", op))
		return
	}
	var err error
	switch op {
	case "install":
		if s.opts.ONNX.Status(r.Context()).Ready {
			err = invalidf("the onnx platform is already installed")
		}
	default:
		if _, installed := s.opts.ONNX.Info(); !installed {
			err = invalidf("the onnx platform is not installed")
		} else if g, gerr := s.RequiresGraph(r.Context()); gerr != nil {
			err = gerr
		} else {
			err = refuseIfRequired(g, onnx.Name)
			if err == nil && len(s.opts.ONNX.UserModels()) > 0 {
				// models installed from the Onnx searcher are in no catalog entry, so the
				// graph does not know them: removing the platform would delete them silently
				err = invalidf("models installed from the Onnx searcher still use the onnx platform: remove them first")
			}
		}
	}
	if err != nil {
		s.fail(w, err)
		return
	}
	if !s.install.TryLock() {
		s.fail(w, errBusy)
		return
	}
	defer s.install.Unlock()
	s.stream(w, r, func(ctx context.Context, emit func(string)) bool {
		if op == "install" {
			platform.Step(ctx, platform.StepEvent{ID: onnx.Name, State: platform.StepRunning})
			return s.finish(ctx, onnx.Name, s.installONNX(ctx, emit))
		}
		var log []string
		rec := func(l string) { log = append(log, l); emit(l) }
		err := s.opts.ONNX.Uninstall(ctx, rec)
		if err != nil {
			rec("Failed to remove the onnx platform: " + err.Error())
		}
		s.writeLog("onnx-platform-uninstall", "onnx", log)
		return err == nil
	})
}

// ONNXSupported is whether this machine has a pinned onnx runtime.
func (s *Store) ONNXSupported() bool { return s.opts.ONNX != nil && s.opts.ONNX.Supported() }

// ONNXReady is whether the onnx platform is installed.
func (s *Store) ONNXReady(ctx context.Context) bool {
	return s.opts.ONNX != nil && s.opts.ONNX.Status(ctx).Ready
}

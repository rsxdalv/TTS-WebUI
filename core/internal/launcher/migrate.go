package launcher

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

// backupDirName is the folder an install keeps its old micromamba environment in
// after "Migrate with backup": legacy-backup/ in the install root.
//
//	legacy-backup/installer_files/   the moved installer_files/ (env, mamba, ...)
//	legacy-backup/markers/<name>     the moved legacy markers of installer_scripts/
//	legacy-backup/backup.json        written last: its presence means the backup is whole
//
// Nothing here deletes the backup; the user does that when they are sure.
const backupDirName = "legacy-backup"

// backupInfo is backup.json.
type backupInfo struct {
	Created time.Time `json:"created"`
	// Markers are the names moved out of installer_scripts/.
	Markers []string `json:"markers"`
	// Files is true when installer_files/ was moved.
	Files bool `json:"files"`
}

func backupDir(l *Launcher) string { return filepath.Join(l.root.Dir(), backupDirName) }

// hasBackup reports whether a finished backup is in the folder.
func (l *Launcher) hasBackup() bool {
	_, err := os.Stat(filepath.Join(backupDir(l), "backup.json"))
	return err == nil
}

// migrateToBackup moves installer_files/ and the legacy markers into
// legacy-backup/. A rename on one volume is instant, whatever the size. If one
// move fails the ones already done are moved back, so the folder is as it was.
func (l *Launcher) migrateToBackup() error {
	bdir := backupDir(l)
	if _, err := os.Lstat(bdir); err == nil {
		return fmt.Errorf("%s already exists: restore it or remove it first", backupDirName)
	}
	if err := os.MkdirAll(filepath.Join(bdir, "markers"), 0o755); err != nil {
		return err
	}
	info := backupInfo{Created: time.Now().UTC()}
	var undo []func()
	fail := func(err error) error {
		for i := len(undo) - 1; i >= 0; i-- {
			undo[i]()
		}
		_ = os.RemoveAll(bdir) // only what this call made: it refused an existing one above
		return err
	}

	if st, err := os.Stat(l.root.InstallerFiles()); err == nil && st.IsDir() {
		dst := filepath.Join(bdir, "installer_files")
		if err := os.Rename(l.root.InstallerFiles(), dst); err != nil {
			return fail(fmt.Errorf("moving installer_files/ (is a Python, micromamba or Gradio process from it still running?): %w", err))
		}
		src := l.root.InstallerFiles()
		undo = append(undo, func() { _ = os.Rename(dst, src) })
		info.Files = true
	}
	for _, m := range legacyMarkers {
		src := l.root.MarkerFile(m)
		if _, err := os.Stat(src); err != nil {
			continue
		}
		dst := filepath.Join(bdir, "markers", m)
		if err := os.Rename(src, dst); err != nil {
			return fail(fmt.Errorf("moving %s: %w", m, err))
		}
		undo = append(undo, func() { _ = os.Rename(dst, src) })
		info.Markers = append(info.Markers, m)
	}
	raw, _ := json.MarshalIndent(info, "", "  ")
	if err := os.WriteFile(filepath.Join(bdir, "backup.json"), raw, 0o644); err != nil {
		return fail(err)
	}
	return nil
}

// restoreFromBackup moves what migrateToBackup moved back. It refuses when
// something is in the way, so nothing of the new layout or a newer install is
// overwritten. The new layout's own folders (.venvs/, platforms/, cache/) are
// left where they are.
func (l *Launcher) restoreFromBackup() error {
	bdir := backupDir(l)
	raw, err := os.ReadFile(filepath.Join(bdir, "backup.json"))
	if err != nil {
		return errors.New("there is no finished backup to restore")
	}
	var info backupInfo
	if err := json.Unmarshal(raw, &info); err != nil {
		return fmt.Errorf("backup.json is not readable: %w", err)
	}
	if info.Files {
		if _, err := os.Lstat(l.root.InstallerFiles()); err == nil {
			return errors.New("installer_files/ exists again; move or remove it before restoring")
		}
	}
	for _, m := range info.Markers {
		if _, err := os.Lstat(l.root.MarkerFile(m)); err == nil {
			return fmt.Errorf("installer_scripts/%s exists again; move or remove it before restoring", m)
		}
	}
	var undo []func()
	fail := func(err error) error {
		for i := len(undo) - 1; i >= 0; i-- {
			undo[i]()
		}
		return err
	}
	if info.Files {
		src, dst := filepath.Join(bdir, "installer_files"), l.root.InstallerFiles()
		if err := os.Rename(src, dst); err != nil {
			return fail(fmt.Errorf("moving installer_files/ back: %w", err))
		}
		undo = append(undo, func() { _ = os.Rename(dst, src) })
	}
	for _, m := range info.Markers {
		src, dst := filepath.Join(bdir, "markers", m), l.root.MarkerFile(m)
		if err := os.Rename(src, dst); err != nil {
			return fail(fmt.Errorf("moving %s back: %w", m, err))
		}
		undo = append(undo, func() { _ = os.Rename(dst, src) })
	}
	// Whole again: drop the now empty backup folder. backup.json goes first, so a
	// half-removed folder never looks like a backup.
	_ = os.Remove(filepath.Join(bdir, "backup.json"))
	_ = os.Remove(filepath.Join(bdir, "markers"))
	_ = os.Remove(bdir)
	return nil
}

// handleMigrate is POST /api/app/migrate: "Migrate with backup".
func (l *Launcher) handleMigrate() http.Handler {
	return l.handleLayoutMove("migrate", func() string {
		if !l.legacy() {
			return "this folder is not on the old environment"
		}
		return ""
	}, l.migrateToBackup)
}

// handleRestore is POST /api/app/restore: "Restore from backup".
func (l *Launcher) handleRestore() http.Handler {
	return l.handleLayoutMove("restore", func() string {
		if !l.hasBackup() {
			return "there is no backup to restore"
		}
		return ""
	}, l.restoreFromBackup)
}

// handleLayoutMove runs a move of the install's files: not while the app or an
// install step runs, since they hold files of the folder being moved.
func (l *Launcher) handleLayoutMove(name string, refuse func() string, do func() error) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		l.stepMu.Lock()
		defer l.stepMu.Unlock()
		if l.refuseWhileBusy(w, name) {
			return
		}
		if l.appRunning() {
			http.Error(w, "stop the app first (Stop all): it runs from the files being moved", http.StatusConflict)
			return
		}
		if msg := refuse(); msg != "" {
			http.Error(w, msg, http.StatusBadRequest)
			return
		}
		if err := do(); err != nil {
			http.Error(w, name+" failed: "+err.Error(), http.StatusConflict)
			return
		}
		l.forgetUpdate()
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"ok":true}`))
	})
}

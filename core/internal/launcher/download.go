package launcher

import (
	"archive/zip"
	"context"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

// canonicalDownloadURL is the default release zip URL.
const canonicalDownloadURL = "https://github.com/rsxdalv/TTS-WebUI/releases/download/v0.0.0/tts-webui-installer.zip"

// downloadAndExtract downloads the zip at url to release.zip in destDir and
// extracts it over destDir. Progress lines are written to lg. A failed download
// or extraction removes release.zip.
//
// The zip has no checksum or signature. Tracked files are overwritten, so local
// edits to them are lost, the sample voices and a few files under data/
// included. outputs, favorites, config.json and .env are not in the zip.
func downloadAndExtract(ctx context.Context, url, destDir string, lg *Log) error {
	if err := os.MkdirAll(destDir, 0o755); err != nil {
		return fmt.Errorf("creating dest dir: %w", err)
	}

	// --- Download ---
	lg.AddLine(fmt.Sprintf("Downloading %s", url))

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return fmt.Errorf("building request: %w", err)
	}
	// Use the default transport (TLS-verified, no InsecureSkipVerify).
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return fmt.Errorf("downloading release: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("download: HTTP %d", resp.StatusCode)
	}

	zipPath := filepath.Join(destDir, "release.zip")
	f, err := os.Create(zipPath)
	if err != nil {
		return fmt.Errorf("creating zip file: %w", err)
	}

	total := resp.ContentLength
	written, err := copyWithProgress(ctx, f, resp.Body, total, lg)
	f.Close()
	if err != nil {
		// Do not leave half an archive in the install folder.
		_ = os.Remove(zipPath)
		return fmt.Errorf("writing zip: %w", err)
	}
	lg.AddLine(fmt.Sprintf("Download complete (%d bytes)", written))

	// --- Extract ---
	lg.AddLine("Extracting archive...")
	if err := extractZip(ctx, zipPath, destDir, lg); err != nil {
		_ = os.Remove(zipPath)
		return fmt.Errorf("extracting: %w", err)
	}
	if err := os.Remove(zipPath); err != nil {
		lg.AddLine(fmt.Sprintf("warning: could not remove %s: %v", zipPath, err))
	}
	lg.AddLine("Extraction complete.")
	return nil
}

// copyWithProgress copies from src to dst, reporting progress every 5 MB.
func copyWithProgress(ctx context.Context, dst io.Writer, src io.Reader, total int64, lg *Log) (int64, error) {
	const chunkSize = 5 << 20 // 5 MB
	buf := make([]byte, 32*1024)
	var written int64
	var nextReport int64 = chunkSize
	for {
		if ctx.Err() != nil {
			return written, ctx.Err()
		}
		n, rerr := src.Read(buf)
		if n > 0 {
			nw, werr := dst.Write(buf[:n])
			written += int64(nw)
			if werr != nil {
				return written, werr
			}
			if written >= nextReport {
				if total > 0 {
					pct := written * 100 / total
					lg.AddLine(fmt.Sprintf("  %d%% (%d / %d bytes)", pct, written, total))
				} else {
					lg.AddLine(fmt.Sprintf("  %d bytes downloaded", written))
				}
				nextReport = written + chunkSize
			}
		}
		if rerr == io.EOF {
			break
		}
		if rerr != nil {
			return written, rerr
		}
	}
	return written, nil
}

// commonTopDir returns "dir/" when every entry lives under the same single
// top-level folder, otherwise "". A zip with files at the root, or with several
// top-level entries (such as .git/ plus installer_scripts/), is not stripped.
func commonTopDir(files []*zip.File) string {
	prefix := ""
	for _, f := range files {
		i := strings.Index(f.Name, "/")
		if i < 0 {
			return "" // a file at the zip root
		}
		top := f.Name[:i+1]
		if prefix == "" {
			prefix = top
		} else if prefix != top {
			return ""
		}
	}
	return prefix
}

// extractZip extracts a zip archive into destDir, stripping the top-level
// directory only when all entries share one. An entry that points outside
// destDir is refused.
//
// This is not a staged swap: an interrupted extraction leaves old and new files
// mixed until the update is run again. Interrupting a real update since
// archive.json moved to the end is not verified (unit test only).
func extractZip(ctx context.Context, zipPath, destDir string, lg *Log) error {
	r, err := zip.OpenReader(zipPath)
	if err != nil {
		return fmt.Errorf("opening zip: %w", err)
	}
	defer r.Close()

	return extractEntries(ctx, r.File, destDir, lg)
}

// extractEntries is extractZip for an archive that is already open.
func extractEntries(ctx context.Context, entries []*zip.File, destDir string, lg *Log) error {
	// Cleaned and absolute, as the targets it is compared with are.
	destDir, err := filepath.Abs(destDir)
	if err != nil {
		return fmt.Errorf("resolving the destination: %w", err)
	}

	// Detect the common prefix (strip the top-level zip directory).
	prefix := commonTopDir(entries)

	// archive.json says which commit the files are. It is written last, so an
	// extraction that stops half way (a killed launcher, a full disk) leaves the old
	// commit and the update step keeps offering the update (found by killing the
	// launcher mid-update: with archive.json first, it said "up to date" over mixed files).
	files := make([]*zip.File, 0, len(entries))
	var marker []*zip.File
	for _, f := range entries {
		if strings.TrimPrefix(f.Name, prefix) == archiveMarker {
			marker = append(marker, f)
			continue
		}
		files = append(files, f)
	}
	files = append(files, marker...)

	for _, f := range files {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		name := strings.TrimPrefix(f.Name, prefix)
		if name == "" {
			continue
		}
		target, ok := zipTarget(destDir, name)
		if !ok {
			return fmt.Errorf("zip-slip attempt: %q", f.Name)
		}
		if f.FileInfo().IsDir() {
			if err := os.MkdirAll(target, 0o755); err != nil {
				return err
			}
			continue
		}
		if err := extractFile(f, target); err != nil {
			return fmt.Errorf("extracting %q: %w", f.Name, err)
		}
	}
	lg.AddLine(fmt.Sprintf("Extracted %d entries", len(entries)))
	return nil
}

// zipTarget is the path of the zip entry name under destDir, and whether it
// stays inside (the zip-slip guard). destDir must be a cleaned path, such as
// filepath.Abs returns; a root ("/", `C:\`) already ends in a separator.
func zipTarget(destDir, name string) (string, bool) {
	sep := string(os.PathSeparator)
	target := filepath.Join(destDir, filepath.FromSlash(name))
	return target, target == destDir || strings.HasPrefix(target, strings.TrimSuffix(destDir, sep)+sep)
}

// extractFile writes one zip file entry to disk.
func extractFile(f *zip.File, target string) error {
	target = extractTarget(target)
	if target == "" {
		return nil
	}
	if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
		return err
	}
	rc, err := f.Open()
	if err != nil {
		return err
	}
	defer rc.Close()
	out, err := os.OpenFile(target, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o644)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, rc); err != nil {
		out.Close()
		return err
	}
	if err := out.Close(); err != nil {
		return err
	}
	return applyZipMode(f, target)
}

// applyZipMode gives target the permission bits the zip entry stores, so
// start_tts_webui.command and the launcher binaries keep 0755 on Linux and macOS
// (R2-2). Only the 0777 bits are used: never setuid, setgid or sticky. Only an
// entry made on Unix carries such bits; any other (a zip made on Windows, which
// Go reports as 0666) keeps the default 0644. On Windows, chmod only toggles
// read-only, so nothing is done there.
func applyZipMode(f *zip.File, target string) error {
	const creatorUnix = 3
	perm := f.Mode().Perm()
	if runtime.GOOS == "windows" || f.CreatorVersion>>8 != creatorUnix || perm == 0 {
		return nil
	}
	return os.Chmod(target, perm)
}

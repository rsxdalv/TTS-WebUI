package audioenc

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

// ErrNoFFmpeg means no usable ffmpeg was found, or it cannot make the format.
var ErrNoFFmpeg = errors.New("audioenc: ffmpeg is not available for this format")

// FindFFmpeg looks for ffmpeg the way the rest of the core does, but with the uv
// platform's pinned build first: it has libmp3lame, and the old conda build in
// installer_files/env (ffmpeg 4.4.2 for Windows) does not, so its mp3 is broken.
// Then the project environment, then PATH. It returns "" when there is none.
func FindFFmpeg(root string) string {
	name := "ffmpeg"
	if runtime.GOOS == "windows" {
		name = "ffmpeg.exe"
	}
	for _, dir := range []string{
		filepath.Join(root, "platforms", "uv", "tools", "ffmpeg", "bin"),
		filepath.Join(root, "installer_files", "env", "Library", "bin"),
		filepath.Join(root, "installer_files", "env", "bin"),
		filepath.Join(root, "installer_files", "env", "Scripts"),
	} {
		p := filepath.Join(dir, name)
		if st, err := os.Stat(p); err == nil && st.Mode().IsRegular() {
			return p
		}
	}
	if p, err := exec.LookPath("ffmpeg"); err == nil {
		return p
	}
	return ""
}

// ffmpegArgs are the encoder settings per format (128 kbps, like the speech API's
// clients expect from mp3; AAC-LC with ffmpeg's own encoder, in ADTS frames).
var ffmpegArgs = map[Format][]string{
	MP3: {"-c:a", "libmp3lame", "-b:a", "128k", "-f", "mp3"},
	AAC: {"-c:a", "aac", "-b:a", "128k", "-f", "adts"},
}

// EncodeWithFFmpeg converts a WAV file to mp3 or aac by running the ffmpeg at exe
// as a separate process (never linked into the core: ffmpeg's builds are GPL, and
// the mp3 encoder library is LGPL). It uses temporary files rather than pipes so
// the mp3 gets its seekable header (gapless playback).
func EncodeWithFFmpeg(ctx context.Context, exe string, f Format, wav []byte) ([]byte, error) {
	args, ok := ffmpegArgs[f]
	if !ok {
		return nil, fmt.Errorf("audioenc: ffmpeg makes mp3 and aac, not %s", f)
	}
	if exe == "" {
		return nil, ErrNoFFmpeg
	}
	dir, err := os.MkdirTemp("", "tts-webui-encode-")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(dir)
	in, out := filepath.Join(dir, "in.wav"), filepath.Join(dir, "out."+f.Extension())
	if err := os.WriteFile(in, wav, 0o600); err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, exe, append(append([]string{"-v", "error", "-y", "-i", in, "-vn"}, args...), out)...)
	// The provider's Linux build is shared: ffmpeg loads libav* from ../lib.
	if runtime.GOOS == "linux" && strings.Contains(filepath.ToSlash(exe), "/tools/ffmpeg/") {
		cmd.Env = append(os.Environ(), "LD_LIBRARY_PATH="+filepath.Join(filepath.Dir(exe), "..", "lib"))
	}
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		msg := strings.TrimSpace(stderr.String())
		if strings.Contains(msg, "Unknown encoder") || strings.Contains(msg, "Encoder not found") {
			return nil, fmt.Errorf("%w: this ffmpeg has no %s encoder (%s)", ErrNoFFmpeg, f, firstLine(msg))
		}
		return nil, fmt.Errorf("audioenc: ffmpeg could not make %s: %v: %s", f, err, tail(msg, 300))
	}
	b, err := os.ReadFile(out)
	if err != nil {
		return nil, err
	}
	if len(b) < 64 {
		return nil, fmt.Errorf("audioenc: ffmpeg wrote only %d bytes of %s", len(b), f)
	}
	return b, nil
}

func firstLine(s string) string {
	if i := strings.IndexByte(s, '\n'); i >= 0 {
		return s[:i]
	}
	return s
}

func tail(s string, n int) string {
	if len(s) > n {
		return "..." + s[len(s)-n:]
	}
	return s
}

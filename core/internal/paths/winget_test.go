package paths

import (
	"os"
	"path/filepath"
	"slices"
	"testing"
)

func TestInWinget(t *testing.T) {
	base := t.TempDir()
	for _, tc := range []struct {
		name string
		dir  []string
		want bool
	}{
		{"user link", []string{"AppData", "Local", "Microsoft", "WinGet", "Links"}, true},
		{"user package", []string{"AppData", "Local", "Microsoft", "WinGet", "Packages", "TTS-WebUI.Ignition_Microsoft.Winget.Source_8wekyb3d8bbwe"}, true},
		{"machine link", []string{"Program Files", "WinGet", "Links"}, true},
		{"another case", []string{"microsoft", "winget", "links"}, true},
		{"zip folder", []string{"Downloads", "tts-webui-installer"}, false},
		{"a folder merely named after winget", []string{"WinGet", "tts-webui"}, false},
		{"Links of something else", []string{"my-winget", "Links"}, false},
	} {
		exe := filepath.Join(base, filepath.Join(tc.dir...), "tts-webui.exe")
		if got := InWinget(exe); got != tc.want {
			t.Errorf("%s: InWinget(%q) = %v, want %v", tc.name, exe, got, tc.want)
		}
	}
}

// symlink makes link point at a new file target, or skips the test where the
// system does not allow symlinks.
func symlink(t *testing.T, target, link string) {
	t.Helper()
	for _, p := range []string{target, link} {
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(target, []byte("exe"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(target, link); err != nil {
		t.Skip("cannot create a symlink here:", err)
	}
}

// Either end of a link can be the one in winget's folders: `winget install
// --location` puts the program elsewhere and only the link in WinGet\Links.
func TestInWingetThroughALink(t *testing.T) {
	base := t.TempDir()
	custom := filepath.Join(base, "custom", "tts-webui.exe")
	link := filepath.Join(base, "WinGet", "Links", "tts-webui.exe")
	symlink(t, custom, link)
	if !InWinget(link) {
		t.Error("a link in WinGet\\Links is not seen as winget's")
	}

	inPackages := filepath.Join(base, "WinGet", "Packages", "pkg", "tts-webui.exe")
	alias := filepath.Join(base, "bin", "tts-webui.exe")
	symlink(t, inPackages, alias)
	if !InWinget(alias) {
		t.Error("a link to a program in WinGet\\Packages is not seen as winget's")
	}
}

func mkInstall(t *testing.T, dir string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Join(dir, "installer_scripts"), 0o755); err != nil {
		t.Fatal(err)
	}
}

func TestDefaultIsTheBinarysFolder(t *testing.T) {
	base := t.TempDir()
	dir := filepath.Join(base, "tts-webui")
	root, unused, err := defaultFor(filepath.Join(dir, "tts-webui.exe"), filepath.Join(base, "local"), base)
	if err != nil {
		t.Fatal(err)
	}
	if root.Dir() != dir || len(unused) != 0 {
		t.Errorf("root = %q, unused = %q, want %q and none", root.Dir(), unused, dir)
	}
}

func TestDefaultForWingetIsInLocalAppData(t *testing.T) {
	base := t.TempDir()
	local := filepath.Join(base, "AppData", "Local")
	want := filepath.Join(local, "TTS-WebUI")
	for _, dir := range []string{"Links", filepath.Join("Packages", "pkg")} {
		exe := filepath.Join(local, "Microsoft", "WinGet", dir, "tts-webui.exe")
		root, unused, err := defaultFor(exe, local, base)
		if err != nil {
			t.Fatal(err)
		}
		if root.Dir() != want || len(unused) != 0 {
			t.Errorf("%s: root = %q, unused = %q, want %q and none", dir, root.Dir(), unused, want)
		}
	}
}

func TestDefaultForWingetNamesInstallsItPassesOver(t *testing.T) {
	base := t.TempDir()
	local := filepath.Join(base, "AppData", "Local")
	home := filepath.Join(base, "home")
	links := filepath.Join(local, "Microsoft", "WinGet", "Links")
	exe := filepath.Join(links, "tts-webui.exe")
	inHome := filepath.Join(home, "TTS-WebUI")
	mkInstall(t, links)
	mkInstall(t, inHome)

	root, unused, err := defaultFor(exe, local, home)
	if err != nil {
		t.Fatal(err)
	}
	if want := []string{links, inHome}; !slices.Equal(unused, want) {
		t.Errorf("unused = %q, want %q", unused, want)
	}

	// Once the default folder has an install, there is nothing to point out.
	mkInstall(t, root.Dir())
	if _, unused, _ := defaultFor(exe, local, home); len(unused) != 0 {
		t.Errorf("unused = %q with an install in the default folder, want none", unused)
	}
}

func TestDefaultForWingetNeedsLocalAppData(t *testing.T) {
	exe := filepath.Join(t.TempDir(), "WinGet", "Links", "tts-webui.exe")
	if root, _, err := defaultFor(exe, "", ""); err == nil {
		t.Errorf("root = %q, want an error", root.Dir())
	}
}

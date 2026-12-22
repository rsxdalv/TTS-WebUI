package audiocpp

import (
	"regexp"
	"strings"
	"testing"
)

// models.generated.json is read by code that panics on a bad file, and every package it
// offers must be something the platform can check: https, a sha256, a size, the GGUF
// among its files, and names that do not collide.
func TestGeneratedModelsAreCompleteAndDistinct(t *testing.T) {
	sha64 := regexp.MustCompile(`^[0-9a-f]{64}$`)
	pkgs, ids, dirs := map[string]bool{}, map[string]bool{}, map[string]bool{}
	n := 0
	for _, m := range Models {
		if pkgs[m.Package] || ids[m.ID] || dirs[m.Dir] {
			t.Errorf("%s: package, id or dir is used twice", m.Package)
		}
		pkgs[m.Package], ids[m.ID], dirs[m.Dir] = true, true, true
		if m.Source != "" {
			continue
		}
		n++
		if m.Verified || m.Family == "" || m.Status == "" {
			t.Errorf("%s: %+v", m.Package, m)
		}
		hasGGUF := false
		for _, g := range m.ModelFiles() {
			found := false
			for _, f := range m.Files {
				found = found || f.Rel == g
			}
			if !found {
				t.Errorf("%s: GGUF %s is not in its files", m.Package, g)
			}
		}
		for _, f := range m.Files {
			if !sha64.MatchString(f.SHA256) || !strings.HasPrefix(f.URL, "https://huggingface.co/") || f.Size <= 0 || strings.Contains(f.Rel, "..") {
				t.Errorf("%s: file %+v", m.Package, f)
			}
			hasGGUF = hasGGUF || f.Rel == m.GGUF
		}
		if !hasGGUF {
			t.Errorf("%s: GGUF %s is not in its files", m.Package, m.GGUF)
		}
		if len(m.Dir) > 40 {
			t.Errorf("%s: dir %q is long for a Windows path", m.Package, m.Dir)
		}
	}
	if n < 10 {
		t.Errorf("only %d generated models: is models.generated.json empty?", n)
	}
}

// A hand-written model stands in for the generated package it names.
func TestAHandWrittenModelReplacesItsGeneratedPackage(t *testing.T) {
	for _, src := range []string{"pocket_tts_english_q8_0", "kokoro_82m_q8_0"} {
		for _, m := range Models {
			if m.Package == "audiocpp_"+src {
				t.Errorf("%s is in the list twice (generated next to the hand-written one)", src)
			}
		}
	}
}

// The generated list carries request options for text-to-speech models too (Maya1 cannot
// speak without its `instruct`), and runs voice conversion and stem separation families as
// their own tasks. No option names a file on the server: the page cannot fill it.
func TestGeneratedOptionsAndAudioTasks(t *testing.T) {
	byPkg := map[string]Model{}
	for _, m := range Models {
		byPkg[m.Package] = m
	}
	maya, ok := byPkg["audiocpp_maya1_q8_0"]
	if !ok {
		t.Fatal("maya1_q8_0 is not offered (the 3.8 GB Q8 package, besides the 6.4 GB default)")
	}
	if maya.task() != "tts" {
		t.Errorf("maya1_q8_0 task = %q", maya.Task)
	}
	required := ""
	for _, o := range maya.Options {
		if o.Required {
			required = o.Name
		}
	}
	if required != "instruct" {
		t.Errorf("maya1_q8_0 required option = %q, want instruct (options: %+v)", required, maya.Options)
	}
	for pkg, task := range map[string]string{
		"audiocpp_seed_vc_mlx_q8_0": "vc", "audiocpp_rvc_f16": "vc", "audiocpp_meanvc2_120ms_40ms_f32": "vc",
		"audiocpp_tone_color_vc_f32": "vc", "audiocpp_htdemucs_q8_0": "sep", "audiocpp_bs_roformer_q8_0": "sep",
		"audiocpp_mel_band_roformer_q8_0": "sep", "audiocpp_ace_step_turbo_q8_0": "music",
		"audiocpp_soulx_singer_svc_q8_0": "vc",
	} {
		m, ok := byPkg[pkg]
		if !ok {
			t.Errorf("%s is not offered", pkg)
			continue
		}
		if m.Task != task {
			t.Errorf("%s task = %q, want %q", pkg, m.Task, task)
		}
	}
	// A voice-conversion model that takes a speaker reference says so (the page asks for the file).
	if !byPkg["audiocpp_seed_vc_mlx_q8_0"].Clone || byPkg["audiocpp_rvc_f16"].Clone {
		t.Error("Clone: seed_vc takes a reference voice, rvc has voices of its own")
	}
	types := map[string]bool{"int": true, "float": true, "bool": true, "string": true, "enum": true}
	n := 0
	for _, m := range Models {
		for _, o := range m.Options {
			n++
			if !types[o.Type] || strings.HasSuffix(o.Name, "_file") || o.Name == "reference_text" {
				t.Errorf("%s: option %s (%s) is not for the page", m.Package, o.Name, o.Type)
			}
		}
	}
	if n < 100 {
		t.Errorf("only %d request options in the whole list", n)
	}
}

// SoulX-Singer is offered as its conversion package only: the app cannot make the metadata
// files its singing synthesis reads. The server's task for it is "svc", not "vc".
func TestSoulXSingerIsOfferedForConversionOnly(t *testing.T) {
	var got []Model
	for _, m := range Models {
		if m.Family == "soulx_singer" {
			got = append(got, m)
		}
	}
	if len(got) != 1 || got[0].Package != "audiocpp_soulx_singer_svc_q8_0" {
		t.Fatalf("offered SoulX-Singer models = %+v, want the SVC Q8_0 one", got)
	}
	m := got[0]
	if m.task() != "vc" || m.serverTask() != "svc" || !m.needsReference() || m.mode() != "offline" {
		t.Errorf("task %q, server task %q, needs a reference %v, mode %q", m.task(), m.serverTask(), m.needsReference(), m.mode())
	}
	for _, o := range m.Options {
		if o.Name == "control" {
			t.Error("control belongs to singing synthesis")
		}
	}
	if (Model{Family: "seed_vc", Task: "vc"}).serverTask() != "vc" {
		t.Error("another voice conversion family is vc to the server")
	}
}

func TestAWithheldFamilyIsNotOffered(t *testing.T) {
	for _, m := range Models {
		if withheld[m.Family] {
			t.Errorf("%s is offered: its family cannot run as shipped", m.Package)
		}
	}
}

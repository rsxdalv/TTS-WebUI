package onnx

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// Roles only the VITS kind uses. Rule FSTs are a comma separated list of paths
// relative to the model's folder.
const (
	roleRuleFsts = "RuleFsts"
	roleRuleFars = "RuleFars"
	roleDictDir  = "DictDir"
)

// ruleFsts are the text normalisation files of the Chinese and melo archives, in
// the order the sherpa-onnx examples give them.
var ruleFsts = []string{"phone.fst", "date.fst", "number.fst", "new_heteronym.fst"}

// vits: every VITS voice collection of the tts-models release, all run with the
// same options (--vits-model --vits-tokens, plus what the archive has):
//
//	piper, mimic3, inflect   <voice>.onnx or model.onnx, tokens.txt, espeak-ng-data
//	coqui, mms               model.onnx, tokens.txt (no espeak data)
//	melo, ljs, vctk, icefall, zh-hf   model.onnx, tokens.txt, lexicon.txt,
//	                         and for Chinese rule fsts and a jieba dict
func init() {
	Register(Kind{
		Name:     "vits",
		Shape:    ShapeSpeech,
		Releases: []string{"tts-models"},
		Match:    func(e modelcatalog.Entry) bool { return e.Kind == "vits" },
		Program:  "sherpa-onnx-offline-tts",

		SpeedFlag: "--vits-length-scale",
		Discover: func(dir string) (Layout, error) {
			// prefer the plain model when an archive also holds an int8 build (vits-vctk)
			model, err := vitsModelFile(dir)
			if err != nil {
				return nil, err
			}
			l := Layout{RoleModel: model, RoleTokens: "tokens.txt"}
			if err := needFiles(dir, "tokens.txt"); err != nil {
				return nil, err
			}
			if vitsIsDir(filepath.Join(dir, "espeak-ng-data")) {
				l[RoleDataDir] = "espeak-ng-data"
			}
			if vitsIsFile(filepath.Join(dir, "lexicon.txt")) {
				l[RoleLexicon] = "lexicon.txt"
			}
			var fsts []string
			for _, f := range ruleFsts {
				if vitsIsFile(filepath.Join(dir, f)) {
					fsts = append(fsts, f)
				}
			}
			if len(fsts) > 0 {
				l[roleRuleFsts] = strings.Join(fsts, ",")
			}
			if vitsIsFile(filepath.Join(dir, "rule.far")) {
				l[roleRuleFars] = "rule.far"
			}
			if vitsIsDir(filepath.Join(dir, "dict")) {
				l[roleDictDir] = "dict"
			}
			return l, nil
		},
		Args: func(dir string, l Layout) []string {
			a := []string{"--vits-model=" + l.Path(dir, RoleModel), "--vits-tokens=" + l.Path(dir, RoleTokens)}
			if p := l.Path(dir, RoleDataDir); p != "" {
				a = append(a, "--vits-data-dir="+p)
			}
			if p := l.Path(dir, RoleLexicon); p != "" {
				a = append(a, "--vits-lexicon="+p)
			}
			if p := l.Path(dir, roleDictDir); p != "" {
				a = append(a, "--vits-dict-dir="+p)
			}
			if v := l[roleRuleFsts]; v != "" {
				a = append(a, "--tts-rule-fsts="+vitsJoinPaths(dir, v))
			}
			if v := l[roleRuleFars]; v != "" {
				a = append(a, "--tts-rule-fars="+vitsJoinPaths(dir, v))
			}
			return a
		},
	})
}

// vitsModelFile is the one .onnx of the folder; with a plain and an int8 build
// (vits-vctk) the plain one. Anything else is ambiguous.
func vitsModelFile(dir string) (string, error) {
	m, err := filepath.Glob(filepath.Join(dir, "*.onnx"))
	if err != nil {
		return "", err
	}
	var all, plain []string
	for _, p := range m {
		n := filepath.Base(p)
		all = append(all, n)
		if !strings.Contains(n, "int8") {
			plain = append(plain, n)
		}
	}
	switch {
	case len(all) == 0:
		return "", fmt.Errorf("the model archive has no .onnx file")
	case len(all) == 1:
		return all[0], nil
	case len(plain) == 1:
		return plain[0], nil
	}
	return "", fmt.Errorf("the model archive has %d .onnx files (%s): which one is the model is not known", len(all), strings.Join(all, ", "))
}

func vitsJoinPaths(dir, list string) string {
	parts := strings.Split(list, ",")
	for i, p := range parts {
		parts[i] = filepath.Join(dir, filepath.FromSlash(p))
	}
	return strings.Join(parts, ",")
}

func vitsIsDir(p string) bool  { st, err := os.Stat(p); return err == nil && st.IsDir() }
func vitsIsFile(p string) bool { st, err := os.Stat(p); return err == nil && !st.IsDir() }

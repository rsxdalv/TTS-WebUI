package onnx

import (
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// RoleVocoder is the vocoder a model needs as a second asset (deps/Vocoder/).
const RoleVocoder = "Vocoder"

// zipvoice: ZipVoice voice cloning (zh and en), a flow-matching encoder and decoder
// plus a Vocos vocoder that is a separate asset of the vocoder-models release. It
// needs a reference clip and the words spoken in it. It has no speaker ids and no
// speed: the page sends neither.
func init() {
	Register(Kind{
		Name:     "zipvoice",
		Shape:    ShapeSpeech,
		Releases: []string{"tts-models"},
		Match:    func(e modelcatalog.Entry) bool { return strings.Contains(e.Name, "zipvoice") },
		Refuse:   refuseZipvoiceOld,
		Needs: func(modelcatalog.Entry) []Dependency {
			return []Dependency{{Role: RoleVocoder, Release: modelcatalog.VocoderRelease, Name: "vocos_24khz.onnx"}}
		},
		Program:       "sherpa-onnx-offline-tts",
		Reference:     true,
		ReferenceText: true,
		Options:       []string{"num-steps"},

		Discover: func(dir string) (Layout, error) {
			l := Layout{}
			for role, pattern := range map[string]string{RoleEncoder: "encoder*.onnx", RoleDecoder: "decoder*.onnx"} {
				f, err := FindFile(dir, pattern, true) // the int8 build when both are there
				if err != nil {
					return nil, err
				}
				l[role] = f
			}
			if err := needFiles(dir, "tokens.txt"); err != nil {
				return nil, err
			}
			l[RoleTokens] = "tokens.txt"
			if st, err := os.Stat(filepath.Join(dir, "espeak-ng-data")); err != nil || !st.IsDir() {
				return nil, fmt.Errorf("the model archive has no espeak-ng-data")
			}
			l[RoleDataDir] = "espeak-ng-data"
			if _, err := os.Stat(filepath.Join(dir, "lexicon.txt")); err == nil { // zh text
				l[RoleLexicon] = "lexicon.txt"
			}
			return l, nil
		},
		Args: func(dir string, l Layout) []string {
			a := []string{
				"--zipvoice-encoder=" + l.Path(dir, RoleEncoder),
				"--zipvoice-decoder=" + l.Path(dir, RoleDecoder),
				"--zipvoice-tokens=" + l.Path(dir, RoleTokens),
				"--zipvoice-data-dir=" + l.Path(dir, RoleDataDir),
				"--zipvoice-vocoder=" + l.Path(dir, RoleVocoder),
			}
			if l[RoleLexicon] != "" {
				a = append(a, "--zipvoice-lexicon="+l.Path(dir, RoleLexicon))
			}
			return a
		},
		RunArgs: func(_ Layout, in RunInput) []string {
			var a []string
			// The distilled models are meant for 4 steps (the runtime's own example),
			// the others take the runtime default unless the request sets it.
			if n, err := strconv.Atoi(in.Options["num-steps"]); err == nil && n >= 1 && n <= 64 {
				a = append(a, fmt.Sprintf("--num-steps=%d", n))
			}
			a = append(a, "--reference-audio="+in.Reference)
			if in.ReferenceText != "" {
				a = append(a, "--reference-text="+in.ReferenceText)
			}
			return append(a, "--output-filename="+filepath.Join(in.OutDir, "out.wav"), in.Text)
		},
	})
}

// refuseZipvoiceOld: the two archives from August 2025 (no int8 or fp32 in the
// name) hold fm_decoder.onnx, text_encoder.onnx and pinyin.raw. Runtime v1.13.8
// takes --zipvoice-encoder, -decoder, -lexicon and -data-dir (testdata/help) and
// no pinyin file, so it cannot load them. v2.0.3 and v2.0.4 load the files
// (--zipvoice-encoder=text_encoder.onnx --zipvoice-decoder=fm_decoder.onnx) and
// speak English, but only with --zipvoice-lexicon=lexicon-en-us.txt, an asset of
// the tts-models release that the committed list has no entry or checksum for, and
// they cannot read pinyin.raw: no Chinese. Run on 2026-12-09 with the program
// directly, not through the install path. So they stay refused.
func refuseZipvoiceOld(e modelcatalog.Entry) string {
	if e.Precision == "" {
		return "this is the first ZipVoice archive (fm_decoder, text_encoder, pinyin.raw): sherpa-onnx " + RuntimeVersion + " cannot load it, and the newer runtimes need a lexicon-en-us.txt this catalog does not list and read no Chinese from it"
	}
	return refuseFP16(e)
}

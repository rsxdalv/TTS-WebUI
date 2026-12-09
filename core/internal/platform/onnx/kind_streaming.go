package onnx

import (
	"errors"
	"path/filepath"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// Roles of a streaming model that has no encoder/decoder/joiner: each names the
// program option its one file goes to, so a layout says how the model is loaded.
const (
	roleZipformer2CTC = "Zipformer2Ctc" // --zipformer2-ctc-model
	roleNemoCTC       = "NemoCtc"       // --nemo-ctc-model
	roleTOneCTC       = "TOneCtc"       // --t-one-ctc-model
)

// streaming: the online recognizers, run by sherpa-onnx (not -offline) on a whole
// clip. Five ways of loading, told apart by the files in the archive:
//
//	encoder + decoder + joiner  transducer (zipformer, conformer, lstm, nemo, nemotron, x-asr)
//	encoder + decoder           streaming paraformer
//	ctc-*.onnx                  zipformer2 CTC (the 2024 small one)
//	model*.onnx                 one CTC file: NeMo, T-one or zipformer2 CTC
//
// A lone model*.onnx says nothing of its family, so the folder name decides (it
// is the asset's name; sherpa-onnx assets of those families are named for them).
// The old "sherpa-onnx-lstm-*" names are streaming too; the "sherpa-onnx-conformer-*"
// ones are offline transducers and are not matched.
func init() {
	Register(Kind{
		Name:     "streaming",
		Shape:    ShapeTranscribe,
		Releases: []string{"asr-models"},
		Match: func(e modelcatalog.Entry) bool {
			return IsStreaming(e.Name) || strings.HasPrefix(e.Name, "sherpa-onnx-lstm-")
		},
		Refuse:    refuseFP16,
		Program:   "sherpa-onnx",
		InputRate: 16000,
		Mono:      true,
		Discover: func(dir string) (Layout, error) {
			tokens, err := FindFile(dir, "tokens.txt", false)
			if err != nil {
				return nil, err
			}
			l := Layout{RoleTokens: tokens}
			find := func(role, pattern string) bool {
				f, err := FindFile(dir, pattern, true)
				if err == nil {
					l[role] = f
				}
				return err == nil
			}
			switch {
			case find(RoleEncoder, "encoder*.onnx"):
				if !find(RoleDecoder, "decoder*.onnx") {
					return nil, errors.New("the archive has an encoder but no decoder")
				}
				find(RoleJoiner, "joiner*.onnx") // none: a paraformer
			case find(roleZipformer2CTC, "ctc-*.onnx"):
			case find(RoleModel, "model*.onnx"):
				f := l[RoleModel]
				delete(l, RoleModel)
				name := strings.ToLower(filepath.Base(dir))
				switch {
				case strings.Contains(name, "nemo"):
					l[roleNemoCTC] = f
				case strings.Contains(name, "t-one"):
					l[roleTOneCTC] = f
				default:
					l[roleZipformer2CTC] = f
				}
			default:
				return nil, errors.New("no streaming model files found (encoder/decoder/joiner, ctc-*.onnx or model*.onnx)")
			}
			return l, nil
		},
		Args: func(dir string, l Layout) []string {
			a := []string{"--tokens=" + l.Path(dir, RoleTokens)}
			switch {
			case l[RoleJoiner] != "":
				return append(a, "--encoder="+l.Path(dir, RoleEncoder), "--decoder="+l.Path(dir, RoleDecoder), "--joiner="+l.Path(dir, RoleJoiner))
			case l[RoleEncoder] != "":
				return append(a, "--paraformer-encoder="+l.Path(dir, RoleEncoder), "--paraformer-decoder="+l.Path(dir, RoleDecoder))
			case l[roleNemoCTC] != "":
				return append(a, "--nemo-ctc-model="+l.Path(dir, roleNemoCTC))
			case l[roleTOneCTC] != "":
				return append(a, "--t-one-ctc-model="+l.Path(dir, roleTOneCTC))
			}
			return append(a, "--zipformer2-ctc-model="+l.Path(dir, roleZipformer2CTC))
		},
		RunArgs: func(_ Layout, in RunInput) []string { return []string{in.Wav} },
		Parse:   func(output []string, _ RunInput) (Result, error) { return ParseASR(output) },
	})
}

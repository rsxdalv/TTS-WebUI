package onnx

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

// The tail of the offline speech recognizers: one kind per way of loading, all on
// sherpa-onnx-offline and all in the asr-models release. The word each kind takes
// its assets by is in its Match; sense-voice-funasr-nano belongs to sense-voice.
//
//	asr-dolphin       --dolphin-model             dolphin
//	asr-omnilingual   --omnilingual-asr-model     omnilingual
//	asr-medasr        --medasr                    medasr
//	asr-w2v-bert      --w2v-bert-ctc              w2v-bert (sherpa-onnx v2.0.4 only)
//	asr-telespeech    --telespeech-ctc            telespeech
//	asr-zipa          --zipformer-ctc-model       zipa (phone recognizer)
//	asr-tdnn          --tdnn-model                tdnn (the yesno demo)
//	asr-firered-ctc   --fire-red-asr-ctc          fire-red-asr2-ctc
//	asr-firered       --fire-red-asr-encoder/-decoder
//	asr-funasr-nano   --funasr-nano-*             funasr-nano
//	asr-qwen3         --qwen3-asr-*               qwen3-asr, rumble (same files, same options)
//	asr-cohere        --cohere-transcribe-*       cohere-transcribe
//	asr-icefall       --encoder --decoder --joiner  icefall-asr-cv-corpus, icefall-asr-multidataset
//
// w2v-bert has no option in v1.13.8 or v2.0.3 (--medasr and the other CTC options
// reject it: "Expect model type medasr_ctc. Given: 'w2v-bert-ctc'"); v2.0.4 added
// --w2v-bert-ctc (testdata/help-v2), so it is its own kind on that engine.

const (
	roleTokenizer = "Tokenizer" // a folder
	roleFrontend  = "Frontend"
	roleEmbedding = "Embedding"
	roleLLM       = "LLM"
)

var languagePrefixRe = regexp.MustCompile(`^language ([A-Za-z]+)\.\s*`)

func asrTailName(e modelcatalog.Entry) string {
	if e.Release != "asr-models" || strings.HasPrefix(e.Name, "sherpa-onnx-sense-voice-") || IsStreaming(e.Name) {
		return ""
	}
	return strings.ToLower(e.Name)
}

func asrHas(words ...string) func(modelcatalog.Entry) bool {
	return func(e modelcatalog.Entry) bool {
		n := asrTailName(e)
		if n == "" {
			return false
		}
		for _, w := range words {
			if strings.Contains(n, w) {
				return true
			}
		}
		return false
	}
}

// findIn is FindFile for a file in a sub folder: it returns the path relative to
// dir, with slashes.
func findIn(dir, sub, pattern string, preferInt8 bool) (string, error) {
	f, err := FindFile(filepath.Join(dir, filepath.FromSlash(sub)), pattern, preferInt8)
	if err != nil {
		return "", err
	}
	if sub == "" || sub == "." {
		return f, nil
	}
	return sub + "/" + f, nil
}

// findDir is the one folder of dir whose name matches the pattern.
func findDir(dir, pattern string) (string, error) {
	m, _ := filepath.Glob(filepath.Join(dir, pattern))
	var out []string
	for _, p := range m {
		if st, err := os.Stat(p); err == nil && st.IsDir() {
			out = append(out, filepath.Base(p))
		}
	}
	if len(out) != 1 {
		return "", fmt.Errorf("the model archive has %d folders like %s", len(out), pattern)
	}
	return out[0], nil
}

// discoverFiles fills a layout from role → pattern (relative to dir, a sub folder
// allowed); the int8 build is preferred.
func discoverFiles(dir string, patterns map[string]string) (Layout, error) {
	l := Layout{}
	for role, pattern := range patterns {
		sub, pat := filepath.ToSlash(filepath.Dir(pattern)), filepath.Base(pattern)
		f, err := findIn(dir, sub, pat, true)
		if err != nil {
			return nil, err
		}
		l[role] = f
	}
	return l, nil
}

func asrKind(name string, match func(modelcatalog.Entry) bool) Kind {
	return Kind{
		Name:      name,
		Shape:     ShapeTranscribe,
		Releases:  []string{"asr-models"},
		Match:     match,
		Program:   "sherpa-onnx-offline",
		InputRate: 16000,
		Mono:      true,
		Parse:     func(output []string, _ RunInput) (Result, error) { return ParseASR(output) },
	}
}

// refuseFP16Asr: an fp16 build runs only where it was tried on the CPU runtime (see
// kind_fp16_asr.go): FunASR-nano fp16 did; FireRed large fp16 (2 GB) was not run.
func refuseFP16Asr(e modelcatalog.Entry) string {
	if isFP16Asr(e) && !strings.Contains(strings.ToLower(e.Name), "funasr-nano") {
		return refuseFP16FireRed(e)
	}
	return ""
}

// refuseCohere: Cohere Transcribe 2.0 (nano) came after sherpa-onnx v2.0.4, with its own
// features and model type; the 2026-04 Cohere Transcribe builds are not affected.
func refuseCohere(e modelcatalog.Entry) string {
	if strings.Contains(e.Name, "cohere-transcribe-2.") {
		return "Cohere Transcribe 2.0 needs a newer sherpa-onnx than " + runtimeV204 + ": support is not in a release yet"
	}
	return refuseFP16Asr(e)
}

// asrOneModel is a family of one model file and tokens.txt, given to the program by
// one option.
func asrOneModel(name, flag string, match func(modelcatalog.Entry) bool, filePattern string) Kind {
	k := asrKind(name, match)
	k.Refuse = refuseFP16Asr
	k.Discover = func(dir string) (Layout, error) {
		f, err := FindFile(dir, filePattern, true)
		if err != nil {
			return nil, err
		}
		if err := needFiles(dir, "tokens.txt"); err != nil {
			return nil, err
		}
		return Layout{RoleModel: f, RoleTokens: "tokens.txt"}, nil
	}
	k.Args = func(dir string, l Layout) []string {
		return []string{"--" + flag + "=" + l.Path(dir, RoleModel), "--tokens=" + l.Path(dir, RoleTokens)}
	}
	k.RunArgs = func(_ Layout, in RunInput) []string { return []string{in.Wav} }
	return k
}

func init() {
	Register(asrOneModel("asr-dolphin", "dolphin-model", asrHas("-dolphin-"), "model*.onnx"))
	Register(asrOneModel("asr-omnilingual", "omnilingual-asr-model", asrHas("omnilingual-asr"), "model*.onnx"))
	medasr := asrOneModel("asr-medasr", "medasr", asrHas("-medasr-"), "model*.onnx")
	Register(medasr)
	w2v := asrOneModel("asr-w2v-bert", "w2v-bert-ctc", asrHas("-w2v-bert-"), "model*.onnx")
	w2v.Engines = []string{runtimeV204}
	Register(w2v)
	Register(asrOneModel("asr-telespeech", "telespeech-ctc", asrHas("telespeech"), "model*.onnx"))
	// zipa: a CTC phone recognizer, it prints IPA symbols; it loads as a zipformer CTC
	Register(asrOneModel("asr-zipa", "zipformer-ctc-model", asrHas("-zipa-"), "model*.onnx"))
	Register(asrOneModel("asr-firered-ctc", "fire-red-asr-ctc", asrHas("fire-red-asr2-ctc"), "model*.onnx"))

	// the yesno demo is trained on 8 kHz audio
	tdnn := asrOneModel("asr-tdnn", "tdnn-model", asrHas("-tdnn-"), "model*.onnx")
	tdnn.InputRate = 8000
	tdnn.Args = func(dir string, l Layout) []string {
		return []string{"--tdnn-model=" + l.Path(dir, RoleModel), "--tokens=" + l.Path(dir, RoleTokens), "--sample-rate=8000", "--feat-dim=23"}
	}
	Register(tdnn)

	// FireRedASR with the attention decoder (the CTC one is above)
	firered := asrKind("asr-firered", func(e modelcatalog.Entry) bool {
		n := asrTailName(e)
		return n != "" && strings.Contains(n, "fire-red-asr") && !strings.Contains(n, "fire-red-asr2-ctc")
	})
	firered.Refuse = refuseFP16Asr
	firered.MaxSeconds = 60 // the attention decoder is not meant for long clips
	firered.Discover = func(dir string) (Layout, error) {
		l, err := discoverFiles(dir, map[string]string{RoleEncoder: "encoder*.onnx", RoleDecoder: "decoder*.onnx"})
		if err != nil {
			return nil, err
		}
		l[RoleTokens] = "tokens.txt"
		return l, needFiles(dir, "tokens.txt")
	}
	firered.Args = func(dir string, l Layout) []string {
		return []string{
			"--fire-red-asr-encoder=" + l.Path(dir, RoleEncoder),
			"--fire-red-asr-decoder=" + l.Path(dir, RoleDecoder),
			"--tokens=" + l.Path(dir, RoleTokens),
		}
	}
	firered.RunArgs = func(_ Layout, in RunInput) []string { return []string{in.Wav} }
	Register(firered)

	// FunASR-nano: an LLM on top of an encoder; the tokenizer is a folder
	nano := asrKind("asr-funasr-nano", asrHas("-funasr-nano-"))
	nano.Refuse = refuseFP16Asr
	nano.MaxSeconds = 30
	nano.Options = []string{"language", "hotwords"}
	nano.Discover = func(dir string) (Layout, error) {
		l, err := discoverFiles(dir, map[string]string{
			RoleEncoder: "encoder_adaptor*.onnx", roleLLM: "llm*.onnx", roleEmbedding: "embedding*.onnx",
		})
		if err != nil {
			return nil, err
		}
		if l[roleTokenizer], err = findDir(dir, "Qwen3*"); err != nil {
			return nil, err
		}
		return l, nil
	}
	nano.Args = func(dir string, l Layout) []string {
		return []string{
			"--funasr-nano-encoder-adaptor=" + l.Path(dir, RoleEncoder),
			"--funasr-nano-llm=" + l.Path(dir, roleLLM),
			"--funasr-nano-embedding=" + l.Path(dir, roleEmbedding),
			"--funasr-nano-tokenizer=" + l.Path(dir, roleTokenizer),
		}
	}
	nano.RunArgs = func(_ Layout, in RunInput) []string {
		var a []string
		if v := in.Options["language"]; v != "" {
			a = append(a, "--funasr-nano-language="+v)
		}
		if v := in.Options["hotwords"]; v != "" {
			a = append(a, "--funasr-nano-hotwords="+v)
		}
		return append(a, in.Wav)
	}
	Register(nano)

	// Qwen3-ASR: convolution front end, encoder, LLM decoder and a tokenizer folder
	qwen := asrKind("asr-qwen3", asrHas("-qwen3-asr-", "-rumble-"))
	qwen.Parse = func(output []string, _ RunInput) (Result, error) {
		r, err := ParseASR(output)
		if err != nil {
			return r, err
		}
		// rumble starts its text with the language it heard: "language English. ..."
		if m := languagePrefixRe.FindStringSubmatch(r.Text); m != nil {
			r.Text = strings.TrimSpace(r.Text[len(m[0]):])
			r.Labels = append(r.Labels, Label{Name: m[1]})
		}
		return r, nil
	}
	qwen.Refuse = refuseFP16Asr
	qwen.MaxSeconds = 30
	qwen.Options = []string{"hotwords"}
	qwen.Discover = qwen3Discover
	qwen.Args = qwen3Args
	qwen.RunArgs = func(_ Layout, in RunInput) []string {
		var a []string
		if v := in.Options["hotwords"]; v != "" {
			a = append(a, "--qwen3-asr-hotwords="+v)
		}
		return append(a, in.Wav)
	}
	Register(qwen)

	// Cohere Transcribe: 14 languages, exactly one has to be given. The int8 encoder
	// keeps its weights in encoder.int8.onnx.data beside it.
	cohere := asrKind("asr-cohere", asrHas("cohere-transcribe"))
	cohere.Refuse = refuseCohere
	cohere.MaxSeconds = 30
	cohere.Options = []string{"language"}
	cohere.Discover = func(dir string) (Layout, error) {
		l, err := discoverFiles(dir, map[string]string{RoleEncoder: "encoder*.onnx", RoleDecoder: "decoder*.onnx"})
		if err != nil {
			return nil, err
		}
		l[RoleTokens] = "tokens.txt"
		return l, needFiles(dir, "tokens.txt")
	}
	cohere.Args = func(dir string, l Layout) []string {
		return []string{
			"--cohere-transcribe-encoder=" + l.Path(dir, RoleEncoder),
			"--cohere-transcribe-decoder=" + l.Path(dir, RoleDecoder),
			"--tokens=" + l.Path(dir, RoleTokens),
		}
	}
	cohere.RunArgs = func(_ Layout, in RunInput) []string {
		lang := in.Options["language"]
		if lang == "" {
			lang = "en"
		}
		return []string{"--cohere-transcribe-language=" + lang, in.Wav}
	}
	Register(cohere)

	// old icefall transducers (stateless7): the files are in exp/, tokens in data/
	ice := asrKind("asr-icefall", asrHas("icefall-asr-cv-corpus", "icefall-asr-multidataset"))
	ice.Discover = func(dir string) (Layout, error) {
		l, err := discoverFiles(dir, map[string]string{
			RoleEncoder: "exp/encoder*.onnx", RoleDecoder: "exp/decoder*.onnx", RoleJoiner: "exp/joiner*.onnx",
		})
		if err != nil {
			return nil, err
		}
		l[RoleTokens] = "data/lang_bpe_500/tokens.txt"
		return l, needFiles(dir, l[RoleTokens])
	}
	ice.Args = func(dir string, l Layout) []string {
		return []string{
			"--encoder=" + l.Path(dir, RoleEncoder),
			"--decoder=" + l.Path(dir, RoleDecoder),
			"--joiner=" + l.Path(dir, RoleJoiner),
			"--tokens=" + l.Path(dir, RoleTokens),
		}
	}
	ice.RunArgs = func(_ Layout, in RunInput) []string { return []string{in.Wav} }
	Register(ice)
}

// qwen3Discover and qwen3Args are the files and options of every Qwen3-ASR layout (the
// rumble models and the Kitten-ASR kind use them too).
func qwen3Discover(dir string) (Layout, error) {
	l, err := discoverFiles(dir, map[string]string{
		roleFrontend: "conv_frontend*.onnx", RoleEncoder: "encoder*.onnx", RoleDecoder: "decoder*.onnx",
	})
	if err != nil {
		return nil, err
	}
	if err := needFiles(dir, "tokenizer"); err != nil {
		return nil, err
	}
	l[roleTokenizer] = "tokenizer"
	return l, nil
}

func qwen3Args(dir string, l Layout) []string {
	return []string{
		"--qwen3-asr-conv-frontend=" + l.Path(dir, roleFrontend),
		"--qwen3-asr-encoder=" + l.Path(dir, RoleEncoder),
		"--qwen3-asr-decoder=" + l.Path(dir, RoleDecoder),
		"--qwen3-asr-tokenizer=" + l.Path(dir, roleTokenizer),
	}
}

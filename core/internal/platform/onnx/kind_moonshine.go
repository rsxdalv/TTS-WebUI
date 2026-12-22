package onnx

import (
	"github.com/rsxdalv/TTS-WebUI/core/internal/platform/onnx/modelcatalog"
)

const (
	roleMoonPreprocessor    = "Preprocessor"
	roleMoonUncachedDecoder = "UncachedDecoder"
	roleMoonCachedDecoder   = "CachedDecoder"
)

// moonshine: two ways of loading, told apart by the files in the archive.
//
//	v1 (the *-en-int8 builds of 2024): preprocess.onnx, encode.int8.onnx,
//	  uncached_decode.int8.onnx, cached_decode.int8.onnx, tokens.txt
//	v2 (the *-quantized-2026-02-27 builds, all languages): encoder_model.ort,
//	  decoder_model_merged.ort, tokens.txt
//
// Moonshine has no language option: the language is the model's.
func init() {
	Register(Kind{
		Name:       "moonshine",
		Shape:      ShapeTranscribe,
		Releases:   []string{"asr-models"},
		Match:      func(e modelcatalog.Entry) bool { return e.Kind == "moonshine" && !IsStreaming(e.Name) },
		Program:    "sherpa-onnx-offline",
		InputRate:  16000,
		Mono:       true,
		MaxSeconds: 60, // the runtime handles one utterance: longer clips want a VAD in front
		Discover: func(dir string) (Layout, error) {
			tokens, err := FindFile(dir, "tokens.txt", false)
			if err != nil {
				return nil, err
			}
			l := Layout{RoleTokens: tokens}
			if _, err := FindFile(dir, "preprocess*.onnx", true); err == nil {
				for role, pattern := range map[string]string{
					roleMoonPreprocessor:    "preprocess*.onnx",
					RoleEncoder:             "encode*.onnx",
					roleMoonUncachedDecoder: "uncached_decode*.onnx",
					roleMoonCachedDecoder:   "cached_decode*.onnx",
				} {
					f, err := FindFile(dir, pattern, true)
					if err != nil {
						return nil, err
					}
					l[role] = f
				}
				return l, nil
			}
			for role, pattern := range map[string]string{RoleEncoder: "encoder_model*", RoleDecoder: "decoder_model_merged*"} {
				f, err := FindFile(dir, pattern, true)
				if err != nil {
					return nil, err
				}
				l[role] = f
			}
			return l, nil
		},
		Args: func(dir string, l Layout) []string {
			a := []string{"--tokens=" + l.Path(dir, RoleTokens), "--moonshine-encoder=" + l.Path(dir, RoleEncoder)}
			if l[roleMoonPreprocessor] != "" {
				return append(a,
					"--moonshine-preprocessor="+l.Path(dir, roleMoonPreprocessor),
					"--moonshine-uncached-decoder="+l.Path(dir, roleMoonUncachedDecoder),
					"--moonshine-cached-decoder="+l.Path(dir, roleMoonCachedDecoder),
				)
			}
			return append(a, "--moonshine-merged-decoder="+l.Path(dir, RoleDecoder))
		},
		RunArgs: func(_ Layout, in RunInput) []string { return []string{in.Wav} },
		Parse:   func(output []string, _ RunInput) (Result, error) { return ParseASR(output) },
	})
}

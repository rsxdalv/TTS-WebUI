package modelcatalog

import (
	"regexp"
	"strings"
)

// describeName splits an entry's name into what the page shows: Title (the name
// for people), StackKey (shared by the builds of one model, which stack.go puts
// in one item) and VariantLabel (what tells this build from the others of its
// stack). It runs after the app's Annotate, so every field of e is set.
//
// A build differs from another of the same model by size, quality, version,
// precision, chunk length or date: those go to VariantLabel ("nano v0.8, int8").
// What is left is the Title ("Kitten", "Piper amy"). The language is left out of
// the Title when the Language field already says it. StackKey is the Title with
// the task, the language and (on Hugging Face) the author, so other voices,
// languages and authors never stack.
//
// VariantLabel is "" for the plain build, one whose name has none of these marks.
func describeName(e *Entry) {
	var n modelName
	owner := ""
	switch {
	case e.Origin == "huggingface":
		repo := e.Name
		if o, r, ok := strings.Cut(e.Name, "/"); ok {
			owner, repo = o, r
		}
		n = readName(repo, "", true)
		if len(n.words) == 0 { // a repo called only "tiny" or "base-onnx"
			n = modelName{words: []string{repo}}
		}
	default:
		base := strings.TrimSuffix(strings.TrimSuffix(e.Name, ".tar.bz2"), ".onnx")
		base = strings.TrimPrefix(base, "sherpa-onnx-")
		switch {
		case strings.HasPrefix(base, "vits-piper-"):
			n = piperName(e)
		case strings.HasPrefix(base, "UVR"): // numbered models of one collection, not builds of one
			n = modelName{words: strings.Fields(strings.ReplaceAll(strings.Replace(base, "MDXNET", "MDX-NET", 1), "_", " "))}
		default:
			n = readName(base, strings.ToLower(e.Language), false)
		}
	}
	e.Title = n.title()
	if e.Title == "" {
		e.Title = e.Name
	}
	e.VariantLabel = n.label()
	e.StackKey = strings.ToLower(strings.Join([]string{e.Origin, owner, e.Title, e.Task, e.Language}, "/"))
}

// modelName is a name taken apart.
type modelName struct {
	words     []string // what the model is called
	languages []string // languages the Title has to say, because the Language field does not
	sizes     []string // size or quality: nano, 0.6b, medium
	versions  []string
	builds    []string // chunk length, mobile, training steps
	precision []string
	dates     []string
}

func (n modelName) title() string {
	t := strings.Join(n.words, " ")
	if t != "" {
		t = strings.ToUpper(t[:1]) + t[1:]
	}
	if len(n.languages) > 0 {
		t += " (" + strings.Join(n.languages, "/") + ")"
	}
	return strings.TrimSpace(t)
}

func (n modelName) label() string {
	var parts []string
	if s := strings.Join(append(append([]string(nil), n.sizes...), n.versions...), " "); s != "" {
		parts = append(parts, s)
	}
	parts = append(parts, n.builds...)
	parts = append(parts, n.precision...)
	parts = append(parts, n.dates...)
	return strings.Join(parts, ", ")
}

// piperName is "Piper <voice>": vits-piper-<lang>-<voice>-<quality>, which
// ParseName has already read. A few put the quality after an underscore.
func piperName(e *Entry) modelName {
	voice, quality := e.Voice, e.Quality
	if quality == "" {
		if m := voiceQualityRe.FindStringSubmatch(voice); m != nil {
			voice, quality = strings.TrimSuffix(voice, m[0]), m[1]
		}
	}
	n := modelName{words: []string{"Piper"}}
	n.words = append(n.words, strings.Fields(strings.NewReplacer("_", " ", "-", " ").Replace(voice))...)
	if quality != "" {
		n.sizes = []string{quality}
	}
	if e.Precision != "" {
		n.precision = []string{e.Precision}
	}
	return n
}

var (
	voiceQualityRe = regexp.MustCompile(`[_-](x_low|low|medium|high)$`)
	isoDateRe      = regexp.MustCompile(`(^|[-_])(20\d\d-\d{1,2}-\d{1,2})`)
	plainDateRe    = regexp.MustCompile(`^20\d\d[01]\d[0-3]\d$`)
	underVersionRe = regexp.MustCompile(`(^|[-_])([vV]\d+)_(\d+)`)
	dotMarkRe      = regexp.MustCompile(`\.(int8|fp16|fp32|en)($|[-_])`)
	regionRe       = regexp.MustCompile(`(^|[-_])([a-z]{2})[-_]([A-Z]{2})($|[-_])`)
	precisionRe    = regexp.MustCompile(`^(int4|int8|uint8|fp16|fp32|q4|q8|q4f16|bnb4|quantized)$`)
	sizeCountRe    = regexp.MustCompile(`^\d+(\.\d+)?[mb]$`) // 82m, 0.6b, 20M parameters
	versionWordRe  = regexp.MustCompile(`^v\d+(\.\d+)*$`)
	buildRe        = regexp.MustCompile(`^(\d+ms|mobile|\d{4,6}|\d+k|\d+khz|vocab\d+)$`)
	dpdfnetRe      = regexp.MustCompile(`^dpdfnet(\d+)$`)
)

// sizeWords name how big or how good a build is.
var sizeWords = map[string]bool{
	"pico": true, "nano": true, "micro": true, "mini": true, "tiny": true, "small": true, "base": true,
	"medium": true, "large": true, "xlarge": true, "xxlarge": true, "turbo": true, "baseline": true,
	"x~low": true, "low": true, "high": true,
}

// nameLanguages are the codes and words that mean a language inside a sherpa-onnx
// name ("am" is not here: in giga-am it is not Amharic).
var nameLanguages = func() map[string]bool {
	m := map[string]bool{}
	for _, c := range strings.Fields("af ar be bg bn ca cs cy da de el en es et eu fa fi fr ga gl gu he hi hr hu id is it ja ka kk ko lt lv mt ne nl no pl pt ro ru sk sl sq sr sv sw th tn tr uk vi zh yue zh~hans korean thai russian cantonese english vietnamese arabic") {
		m[c] = true
	}
	return m
}()

// phrases are words that a split on - and _ would break. ~ stands for the
// character that must survive.
var phrases = map[string]string{
	"x_low": "x~low", "multi-lang": "multilingual", "zh-hans": "zh~hans", "zh-cn": "zh",
	"non-streaming": "non~streaming", "1600-languages": "1600~languages", "fast-conformer": "fastconformer",
	"sense-voice": "sensevoice", "fire-red": "firered", "fire_red": "firered", "giga-am": "gigaam",
	"ten-vad": "ten~vad", "x-asr": "x~asr", "t-one": "t~one",
}

// phraseRe finds a phrase only as whole words: onnx-asr does not hold x-asr.
var phraseRe = func() *regexp.Regexp {
	var all []string
	for p := range phrases {
		all = append(all, regexp.QuoteMeta(p))
	}
	return regexp.MustCompile(`(^|[-_])(` + strings.Join(all, "|") + `)($|[-_])`)
}()

func joinPhrases(name string) string {
	return phraseRe.ReplaceAllStringFunc(name, func(m string) string {
		g := phraseRe.FindStringSubmatch(m)
		return g[1] + phrases[g[2]] + g[3]
	})
}

// spelled is how a word is written for people.
var spelled = func() map[string]string {
	m := map[string]string{
		"x~low": "x_low", "zh~hans": "zh-Hans", "non~streaming": "non-streaming", "1600~languages": "1600 languages",
		"ten~vad": "TEN VAD", "x~asr": "X-ASR", "t~one": "T-One", "3dspeaker": "3D-Speaker", "campplus": "CAM++",
		"melo": "MeloTTS", "transducer": "transducer", "w2v": "W2V",
		"resnet152": "ResNet152", "resnet221": "ResNet221", "resnet293": "ResNet293",
	}
	for _, w := range strings.Fields("AISHELL ASR BERT CED Canary Citrinet Cohere Conformer Coqui CTC CT DPDFNet Dolphin ERes2Net FastConformer FireRed FunASR GigaAM GigaSpeech GTCRN Icefall Kitten Kokoro Kroko KWS LibriSpeech Libriheavy LSTM Matcha MedASR Mimic3 MMS Moonshine NeMo Nemotron Omnilingual Paraformer Parakeet Pocket PC Qwen3 ResNet34 Reverb Rumble SenseVoice Silero SpeakerNet Spleeter STT Supertonic TDNN TDT TeleSpeech TitaNet TTS Vosk VAD VITS VoxLock WeNet WeNetSpeech WeSpeaker Whisper ZIPA Zipformer ZipVoice Arabic Cantonese English Korean Russian Thai Vietnamese") {
		m[strings.ToLower(w)] = w
	}
	return m
}()

// readName takes a name apart word by word. language is the entry's Language in
// lower case, "" when it has none. keepLanguages leaves language words where they
// are, for a Hugging Face repo, whose language tags are not exact.
func readName(name, language string, keepLanguages bool) modelName {
	var n modelName
	if language == "asr" || language == "kws" || language == "ljs" { // ParseName takes these for codes
		language = ""
	}
	for _, m := range isoDateRe.FindAllStringSubmatch(name, -1) {
		n.dates = append(n.dates, m[2])
	}
	name = isoDateRe.ReplaceAllString(name, "$1")
	name = underVersionRe.ReplaceAllString(name, "$1$2.$3")
	name = dotMarkRe.ReplaceAllString(name, "-$1$2")
	name = regionRe.ReplaceAllString(name, "$1$2~~$3$4")
	name = joinPhrases(name)

	var words []string
	for _, part := range strings.Split(name, "-") {
		if language != "" && strings.ToLower(part) == language {
			words = append(words, part) // zh_en, fa_en: one language field
			continue
		}
		words = append(words, strings.Split(part, "_")...)
	}
	first := ""
	if len(words) > 0 {
		first = strings.ToLower(words[0])
	}

	var languages []string
	for i, w := range words {
		l := strings.ToLower(w)
		switch {
		case l == "" || l == "onnx":
		case precisionRe.MatchString(l):
			n.precision = append(n.precision, l)
		case plainDateRe.MatchString(l):
			n.dates = append(n.dates, l)
		case versionWordRe.MatchString(l):
			n.versions = append(n.versions, l)
		case buildRe.MatchString(l):
			n.builds = append(n.builds, l)
		case sizeWords[l]:
			n.sizes = append(n.sizes, strings.ReplaceAll(l, "~", "_"))
		case sizeCountRe.MatchString(l):
			n.sizes = append(n.sizes, w)
		case dpdfnetRe.MatchString(l):
			n.words = append(n.words, "DPDFNet")
			n.sizes = append(n.sizes, dpdfnetRe.FindStringSubmatch(l)[1])
		// words that only say how the file was made
		case l == "vits" && i == 0 && len(words) > 1 && vitsFamilies[strings.ToLower(words[1])]:
		case first == "vits" && l == "hf":
		case first == "matcha" && (l == "icefall" || l == "tts"):
		case first == "3dspeaker" && (l == "speech" || l == "sv"):
		case l == "bilingual" || l == "trilingual":
		case l == "multilingual" && language == "multi":
		case l == "tts" && i > 0 && strings.ToLower(words[i-1]) == "melo":
		case strings.Contains(w, "~~"): // a language with its region: en_US
			w = strings.Replace(w, "~~", "_", 1)
			if keepLanguages {
				n.words = append(n.words, w)
			} else if !strings.EqualFold(w, language) {
				languages = append(languages, w)
			}
		case strings.HasPrefix(first, "dpdfnet") && l == "hr": // high resolution, not Croatian
			n.words = append(n.words, "HR")
		default:
			if s, ok := spelled[l]; ok {
				w = s
			}
			if !keepLanguages && (nameLanguages[l] || (language != "" && l == language)) {
				languages = append(languages, w)
				continue
			}
			n.words = append(n.words, w)
		}
	}
	// The one language the Language field names needs no repeating; any other
	// (or a list of them) is part of what tells this model apart.
	if len(languages) == 1 && sameLanguage(languages[0], language) {
		languages = nil
	}
	n.languages = languages
	return n
}

func sameLanguage(word, language string) bool {
	w := strings.ToLower(word)
	base, _, _ := strings.Cut(language, "_")
	return w == language || w == base
}

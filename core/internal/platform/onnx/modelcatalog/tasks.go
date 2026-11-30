package modelcatalog

import "strings"

// What a model is for. The same names are used for both sources, so one filter
// covers a sherpa-onnx release and a Hugging Face pipeline.
const (
	TaskTTS         = "tts"           // text to speech
	TaskSTT         = "stt"           // speech to text
	TaskVAD         = "vad"           // voice activity / turn detection
	TaskAudioGen    = "audio-gen"     // music and sound generation
	TaskAudioConv   = "audio-convert" // audio to audio: voice conversion and the like
	TaskEnhancement = "enhancement"   // noise removal
	TaskSeparation  = "separation"    // splitting a mix into stems
	TaskSpeaker     = "speaker"       // who spoke / who is speaking
	TaskPunctuation = "punctuation"
	TaskKWS         = "kws"     // keyword spotting
	TaskTagging     = "tagging" // sound classification
)

// Tasks lists them for the page's filter, in the order shown.
var Tasks = []string{TaskTTS, TaskSTT, TaskVAD, TaskAudioGen, TaskAudioConv, TaskEnhancement, TaskSeparation, TaskSpeaker, TaskPunctuation, TaskKWS, TaskTagging}

// TaskOfTag is the task of a sherpa-onnx release by its tag.
func TaskOfTag(tag string) string {
	for _, r := range SherpaReleases {
		if r.Tag == tag {
			return r.Task
		}
	}
	return ""
}

// taskOfAsset: a release has one task, except asr-models, which also holds the
// voice activity detectors.
func taskOfAsset(releaseTask, name string) string {
	if releaseTask == TaskSTT && strings.Contains(strings.ToLower(name), "vad") {
		return TaskVAD
	}
	return releaseTask
}

// Hugging Face pipeline tags that are speech or audio models, and their task.
// Others (image, text) are not asked for.
var HFPipelines = []struct{ Tag, Task string }{
	{"text-to-speech", TaskTTS},
	{"automatic-speech-recognition", TaskSTT},
	{"voice-activity-detection", TaskVAD},
	{"text-to-audio", TaskAudioGen},
	{"audio-to-audio", TaskAudioConv},
	{"audio-classification", TaskTagging},
}

func hfTask(pipeline string) string {
	for _, p := range HFPipelines {
		if p.Tag == pipeline {
			return p.Task
		}
	}
	return ""
}

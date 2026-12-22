package gradio

import (
	"strings"
)

// UltraSinger (tts_webui_extension.ultrasinger) answers [karaoke track, metadata, folder, zip of the song folder, summary].
// Its page needs the zip's address too, which a history item has no place for, so the answer is the envelope a page reads:
// {history, state: {files_url, summary}}.
func ultrasingerGenerate(c *gradioCall, params any) (any, error) {
	view, err := objectView(params)
	if err != nil {
		return nil, err
	}
	// An empty audio input is null; say what is missing instead of failing on it.
	if !isTruthy(view.Get("audio")) {
		return nil, errReject{"Give a song: upload an audio file first"}
	}
	return resolvedPassThrough("/ultrasinger_generate", ultrasingerAnswer)(c, params)
}

// linkEscaper keeps a file address usable as a Markdown link: a page refuses one with a backslash (a Windows path).
var linkEscaper = strings.NewReplacer(`\`, "%5C", " ", "%20", "<", "%3C", ">", "%3E")

func ultrasingerAnswer(result any) (any, error) {
	parts, err := destructure(resultData(result), 5)
	if err != nil {
		return nil, err
	}
	filesURL := ""
	if u, ok := optProp(parts[3], "url").(string); ok {
		filesURL = linkEscaper.Replace(u)
	}
	summary, _ := parts[4].(string)
	return obj(
		"history", obj("audio", parts[0], "metadata", parts[1], "folder_root", parts[2]),
		"state", obj("files_url", filesURL, "summary", summary),
	), nil
}

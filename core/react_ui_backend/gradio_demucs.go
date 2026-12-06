package react_ui_backend

// demucsStemNames are the stems Demucs answers with, in the order of its output list. The built-in page names them by position.
var demucsStemNames = []string{"drums", "bass", "other", "vocals"}

// demucsStemsOf is the answer of the demucs_stems route: the engine's list of files as history items, one per stem,
// {audio, typeName} (what the built-in Demucs page files). An extension page adds a list answer to its history entry by entry,
// in order, so a page needs no code to name the stems. The "demucs" route keeps its raw list for the built-in page and the
// workflow graph.
func demucsStemsOf(result any) (any, error) {
	files, _ := resultData(result).([]any)
	out := make([]any, 0, len(demucsStemNames))
	for i, name := range demucsStemNames {
		if i >= len(files) {
			break
		}
		out = append(out, obj("audio", files[i], "typeName", name))
	}
	return out, nil
}

package modelcatalog

import (
	"path"
	"strings"
)

// stackEntries makes one item of the entries that share a StackKey (grouping.go).
// hits is filtered and sorted; the answer keeps that order, and an item that
// stands for two or more builds carries all of them in Variants. Paging comes
// after, so a page counts stacks.
//
// A stack takes the place, and the fields, of its first build in the sort order:
// the most downloaded one, the smallest one, and so on. An entry without a key
// is never stacked.
//
// Rows and builds that would read the same are then told apart (tellRowsApart,
// tellBuildsApart).
func stackEntries(hits []Entry) []Entry {
	out := make([]Entry, 0, len(hits))
	at := map[string]int{} // StackKey -> index in out
	builds := map[int][]Entry{}
	for _, e := range hits {
		if e.StackKey == "" {
			out = append(out, e)
			continue
		}
		i, seen := at[e.StackKey]
		if !seen {
			i = len(out)
			at[e.StackKey] = i
			out = append(out, e)
		}
		builds[i] = append(builds[i], e)
	}
	for i, list := range builds {
		if len(list) > 1 {
			tellBuildsApart(list)
			out[i].VariantLabel = list[0].VariantLabel
			out[i].Variants = list
		}
	}
	tellRowsApart(out)
	return out
}

// tellRowsApart adds the language to the Title of rows that differ only by it:
// three "Zipformer" rows become "Zipformer (en)", "Zipformer (ru)" and
// "Zipformer (vi)".
func tellRowsApart(rows []Entry) {
	key := func(e Entry) string { return strings.Join([]string{e.Origin, repoOwner(e), e.Title, e.Task}, "/") }
	first := map[string]string{} // key -> language of its first row
	mixed := map[string]bool{}
	for _, e := range rows {
		k := key(e)
		if l, seen := first[k]; !seen {
			first[k] = e.Language
		} else if l != e.Language {
			mixed[k] = true
		}
	}
	for i := range rows {
		e := &rows[i]
		if e.Title == "" || e.Language == "" || strings.HasSuffix(e.Title, ")") || !mixed[key(*e)] {
			continue
		}
		suffix := " (" + languageText(e.Language) + ")"
		e.Title += suffix
		for j := range e.Variants {
			e.Variants[j].Title += suffix
		}
	}
}

// languageText writes a Language for a title: zh_en is two languages (zh/en),
// en_US is one with its region.
func languageText(language string) string {
	if language == "multi" {
		return "multilingual"
	}
	parts := strings.Split(language, "_")
	if len(parts) > 1 && parts[1] == strings.ToLower(parts[1]) {
		return strings.Join(parts, "/")
	}
	return language
}

// tellBuildsApart adds the file or repo name to the label of builds of one stack
// whose labels are the same (whisper-base and whisper-base-ONNX).
func tellBuildsApart(builds []Entry) {
	count := map[string]int{}
	for _, e := range builds {
		count[e.VariantLabel]++
	}
	for i := range builds {
		e := &builds[i]
		if count[e.VariantLabel] < 2 {
			continue
		}
		name := strings.TrimSuffix(strings.TrimSuffix(path.Base(e.Name), ".tar.bz2"), ".onnx")
		e.VariantLabel = addMark(e.VariantLabel, strings.TrimPrefix(name, "sherpa-onnx-"))
	}
}

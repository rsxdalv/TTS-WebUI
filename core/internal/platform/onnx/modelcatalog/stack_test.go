package modelcatalog

import (
	"strings"
	"testing"
)

func stackNames(entries []Entry) string {
	var s []string
	for _, e := range entries {
		s = append(s, e.Name)
	}
	return strings.Join(s, " ")
}

func TestStackEntries(t *testing.T) {
	hits := []Entry{
		{Name: "a-int8", StackKey: "a"},
		{Name: "b", StackKey: "b"},
		{Name: "loose1"},
		{Name: "a", StackKey: "a"},
		{Name: "loose2"},
		{Name: "a-fp16", StackKey: "a"},
	}
	got := stackEntries(hits)
	if n := stackNames(got); n != "a-int8 b loose1 loose2" {
		t.Fatalf("rows = %q", n)
	}
	if n := stackNames(got[0].Variants); n != "a-int8 a a-fp16" {
		t.Errorf("builds of the stack = %q", n)
	}
	for _, e := range got[0].Variants {
		if e.Variants != nil {
			t.Errorf("build %s carries builds of its own", e.Name)
		}
	}
	for _, e := range got[1:] {
		if e.Variants != nil {
			t.Errorf("%s has one build but %d variants", e.Name, len(e.Variants))
		}
	}
}

func TestSearchPagesStacks(t *testing.T) {
	entries := []Entry{
		{Name: "a-1", StackKey: "a", Downloads: 50},
		{Name: "b-1", StackKey: "b", Downloads: 40},
		{Name: "a-2", StackKey: "a", Downloads: 30},
		{Name: "c-1", StackKey: "c", Downloads: 20},
		{Name: "b-2", StackKey: "b", Downloads: 10},
	}
	r := Search(entries, Query{Sort: "downloads", Stack: true, Limit: 2})
	if r.Total != 3 || r.TotalModels != 5 || stackNames(r.Items) != "a-1 b-1" {
		t.Fatalf("total %d, models %d, page %q", r.Total, r.TotalModels, stackNames(r.Items))
	}
	if n := stackNames(r.Items[1].Variants); n != "b-1 b-2" {
		t.Errorf("builds of b = %q", n)
	}
	r = Search(entries, Query{Sort: "downloads", Stack: true, Limit: 2, Offset: 2})
	if n := stackNames(r.Items); n != "c-1" {
		t.Errorf("second page = %q", n)
	}
	r = Search(entries, Query{Sort: "downloads"})
	if r.Total != 5 || r.Items[0].Variants != nil {
		t.Errorf("without stack: total %d, variants %v", r.Total, r.Items[0].Variants)
	}
}

// Rows that differ only by language say it; another author's row does not count.
func TestRowsToldApart(t *testing.T) {
	got := stackEntries([]Entry{
		{Name: "z-en", Title: "Zipformer", Language: "en", StackKey: "a"},
		{Name: "z-ru", Title: "Zipformer", Language: "ru", StackKey: "b"},
		{Name: "z-ru-int8", Title: "Zipformer", Language: "ru", StackKey: "b", VariantLabel: "int8"},
		{Name: "k", Title: "Kitten", Language: "en", StackKey: "c"},
		{Name: "bob/k", Origin: "huggingface", Title: "Kitten", Language: "de", StackKey: "d"},
	})
	var titles []string
	for _, e := range got {
		titles = append(titles, e.Title)
	}
	if s := strings.Join(titles, ", "); s != "Zipformer (en), Zipformer (ru), Kitten, Kitten" {
		t.Errorf("titles = %q", s)
	}
	if got[1].Variants[1].Title != "Zipformer (ru)" {
		t.Errorf("build title = %q", got[1].Variants[1].Title)
	}
	for language, want := range map[string]string{"zh_en": "zh/en", "en_US": "en_US", "multi": "multilingual"} {
		if s := languageText(language); s != want {
			t.Errorf("languageText(%s) = %q", language, s)
		}
	}
}

func TestSameLabelsToldApart(t *testing.T) {
	got := stackEntries([]Entry{
		{Name: "o/whisper-base", VariantLabel: "base", StackKey: "w"},
		{Name: "o/whisper-base-ONNX", VariantLabel: "base", StackKey: "w"},
		{Name: "o/whisper-tiny", VariantLabel: "tiny", StackKey: "w"},
	})[0]
	want := []string{"base, whisper-base", "base, whisper-base-ONNX", "tiny"}
	for i, e := range got.Variants {
		if e.VariantLabel != want[i] {
			t.Errorf("build %d label = %q, want %q", i, e.VariantLabel, want[i])
		}
	}
	if got.VariantLabel != want[0] {
		t.Errorf("row label = %q", got.VariantLabel)
	}
}

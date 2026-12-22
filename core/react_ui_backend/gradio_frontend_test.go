package react_ui_backend

import (
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"testing"
)

// The frontend names an api in these forms. The last group of each is the name; a `${...}` is not one and does not match.
var frontendCallForms = []*regexp.Regexp{
	regexp.MustCompile(`/api/gradio/([a-z0-9_]+)\b`),
	regexp.MustCompile(`\bgradio(?:<[^()]*>)?\(\s*["']([a-z0-9_]+)["']`), // chains/api.ts
	regexp.MustCompile(`\bengine\(["']([a-z0-9_]+)["']\)`),               // schema-ui/bundled.ts
}

// modelsFnFactory builds three names from its third argument (components/modelsFnFactory.tsx).
var modelsFactoryCall = regexp.MustCompile(`modelsFnFactory\(\s*\w+,\s*\w+,\s*["']([a-z0-9_]+)["']`)

var modelsFactorySuffixes = []string{"_get_models", "_open_model_dir", "_unload_model"}

// frontendGradioCalls maps each api name the frontend (and the example extension pages) posts to the file that does.
func frontendGradioCalls(t *testing.T, frontend string) map[string]string {
	t.Helper()
	calls := map[string]string{}
	for _, dir := range []string{"src", "examples"} {
		err := filepath.WalkDir(filepath.Join(frontend, dir), func(path string, d fs.DirEntry, err error) error {
			if err != nil {
				return err
			}
			if d.IsDir() {
				if d.Name() == "node_modules" {
					return filepath.SkipDir
				}
				return nil
			}
			name := d.Name()
			switch filepath.Ext(name) {
			case ".ts", ".tsx", ".js", ".json":
			default:
				return nil
			}
			if strings.Contains(name, ".test.") {
				return nil
			}
			raw, err := os.ReadFile(path)
			if err != nil {
				return err
			}
			var code strings.Builder
			for _, line := range strings.Split(string(raw), "\n") {
				if s := strings.TrimSpace(line); strings.HasPrefix(s, "//") || strings.HasPrefix(s, "*") || strings.HasPrefix(s, "/*") {
					continue // a comment names routes it does not call
				}
				code.WriteString(line + "\n")
			}
			for _, form := range frontendCallForms {
				for _, m := range form.FindAllStringSubmatch(code.String(), -1) {
					calls[m[1]] = path
				}
			}
			for _, m := range modelsFactoryCall.FindAllStringSubmatch(code.String(), -1) {
				for _, suffix := range modelsFactorySuffixes {
					calls[m[1]+suffix] = path
				}
			}
			return nil
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	return calls
}

// Every api name the frontend calls is in the endpoints table and has an engine that answers it, so a button cannot post
// to a route that is a 404.
func TestEveryGradioCallOfTheFrontendIsRegistered(t *testing.T) {
	calls := frontendGradioCalls(t, filepath.Join("..", "..", "frontend"))
	// one name of each form, so a form that stops matching is noticed
	for _, name := range []string{"rvc_unload_model", "kokoro_generate", "demucs", "chatterbox_tts", "magnet_unload_model"} {
		if calls[name] == "" {
			t.Errorf("the scan of the frontend no longer finds %q", name)
		}
	}
	names := make([]string, 0, len(calls))
	for name := range calls {
		names = append(names, name)
	}
	sort.Strings(names)
	for _, name := range names {
		if gradioEndpoints[name] == nil {
			t.Errorf("%s calls /api/gradio/%s, which is not in gradioEndpoints", calls[name], name)
			continue
		}
		if _, owned := engineOwners[name]; !owned && name != "open_folder" { // open_folder is Go's own
			t.Errorf("%s calls /api/gradio/%s, which no engine owns (engineOwners)", calls[name], name)
		}
	}
}

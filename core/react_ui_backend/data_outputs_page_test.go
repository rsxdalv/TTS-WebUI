package react_ui_backend

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

type outputsPageAnswer struct {
	Items []struct {
		Text string `json:"text"`
	} `json:"items"`
	Total int     `json:"total"`
	Next  *string `json:"next"`
}

func outputsPageFixture(t *testing.T) (root string, srv *httptest.Server) {
	t.Helper()
	root = t.TempDir()
	put := func(dir, body string) {
		d := filepath.Join(root, "c", dir)
		if err := os.MkdirAll(d, 0o755); err != nil {
			t.Fatal(err)
		}
		if body != "" {
			if err := os.WriteFile(filepath.Join(d, dir+".json"), []byte(body), 0o644); err != nil {
				t.Fatal(err)
			}
		}
	}
	// The order comes from the timestamp in the name; the "date" field is only
	// checked to be there.
	put("2024-01-01_10-00-00__a", `{"date":"x","text":"jan"}`)
	put("2024-03-01_10-00-00__b", `{"date":"x","text":"mar"}`)
	put("2024-02-01_10-00-00__c", `{"date":"x","text":"feb"}`)
	put("2024-04-01_10-00-00__nojson", "")
	put("2024-05-01_10-00-00__broken", `{nope`)
	put("2024-06-01_10-00-00__nodate", `{"text":"nodate"}`)
	put("no_stamp_here", `{"date":"x","text":"nostamp"}`)
	put("2024-07-01_10-00-00__e", `{"date":"x","text":"jul"}`)
	// Two of them have an image next to the audio.
	for _, d := range []string{"2024-07-01_10-00-00__e", "2024-02-01_10-00-00__c"} {
		if err := os.WriteFile(filepath.Join(root, "c", d, d+".png"), []byte("PNG"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(filepath.Join(root, "c", "file.txt"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	// A collection the user made.
	for _, d := range []string{"2024-02-02_10-00-00__x", "2024-01-02_10-00-00__y"} {
		dir := filepath.Join(root, "collections", "mine", d)
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, d+".json"), []byte(`{"date":"x","text":"`+d[len(d)-1:]+`"}`), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.MkdirAll(filepath.Join(root, "collections", "empty"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "collections", "stray.txt"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	deps := Deps{Root: root}
	mux.Handle("GET /api/go-data/outputs-page/{name}", newDataOutputsPage(deps))
	mux.Handle("GET /api/go-data/outputs-page/collections/{sub}", newDataOutputsPage(deps))
	mux.Handle("GET /api/go-data/outputs-collections", newDataOutputsCollections(deps))
	srv = httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	return root, srv
}

func outputsPageGet(t *testing.T, srv *httptest.Server, query string) outputsPageAnswer {
	t.Helper()
	resp, body := get(t, srv, "/api/go-data/outputs-page/c"+query, nil)
	if resp.StatusCode != 200 {
		t.Fatalf("%s: %d %s", query, resp.StatusCode, body)
	}
	var a outputsPageAnswer
	if err := json.Unmarshal([]byte(body), &a); err != nil {
		t.Fatalf("%s: %v\n%s", query, err, body)
	}
	return a
}

func texts(a outputsPageAnswer) []string {
	out := []string{}
	for _, it := range a.Items {
		out = append(out, it.Text)
	}
	return out
}

// The page is newest first by the timestamp in the folder name, skips folders
// that have no usable JSON or no date, and a name without a timestamp is last.
func TestOutputsPageOrderAndSkips(t *testing.T) {
	_, srv := outputsPageFixture(t)
	a := outputsPageGet(t, srv, "")
	if want := []string{"jul", "mar", "feb", "jan", "nostamp"}; !slices.Equal(texts(a), want) {
		t.Fatalf("got %v, want %v", texts(a), want)
	}
	if a.Total != 8 || a.Next != nil {
		t.Errorf("total %d (folders, 8), next %v (none)", a.Total, a.Next)
	}
}

// Walking the pages with the cursor gives every item once, in order, also when
// the folder the cursor names is deleted between two requests.
func TestOutputsPageCursor(t *testing.T) {
	root, srv := outputsPageFixture(t)
	var got []string
	query := "?limit=2"
	for pages := 0; ; pages++ {
		if pages > 10 {
			t.Fatal("the cursor does not advance")
		}
		a := outputsPageGet(t, srv, query)
		got = append(got, texts(a)...)
		if a.Next == nil {
			break
		}
		if pages == 0 {
			// The cursor folder disappears (a delete from the page).
			if err := os.RemoveAll(filepath.Join(root, "c", *a.Next)); err != nil {
				t.Fatal(err)
			}
		}
		query = "?limit=2&before=" + *a.Next
	}
	if want := []string{"jul", "mar", "feb", "jan", "nostamp"}; !slices.Equal(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
}

func TestOutputsPageBadInput(t *testing.T) {
	_, srv := outputsPageFixture(t)
	for path, want := range map[string]int{
		"/api/go-data/outputs-page/.hidden":        404,
		"/api/go-data/outputs-page/a%2fb":          404,
		"/api/go-data/outputs-page/c?limit=0":      400,
		"/api/go-data/outputs-page/c?limit=x":      400,
		"/api/go-data/outputs-page/c?before=..":    400,
		"/api/go-data/outputs-page/c?before=a%2fb": 400,
		"/api/go-data/outputs-page/nosuch":         200,
	} {
		if resp, body := get(t, srv, path, nil); resp.StatusCode != want {
			t.Errorf("%s: %d %q, want %d", path, resp.StatusCode, body, want)
		}
	}
	// A missing collection is an empty page, and limit is capped.
	if _, body := get(t, srv, "/api/go-data/outputs-page/nosuch", nil); !strings.Contains(body, `"items":[]`) || !strings.Contains(body, `"total":0`) {
		t.Errorf("empty collection: %s", body)
	}
	if a := outputsPageGet(t, srv, "?limit=100000"); len(a.Items) != 5 {
		t.Errorf("a large limit still answers: %d items", len(a.Items))
	}
}

// The collections list is outputs, favorites, then the folders of collections/
// sorted; a collection pages like the others, and its audio URL is below
// collections/ (a served directory).
func TestOutputsPageCollections(t *testing.T) {
	_, srv := outputsPageFixture(t)
	_, body := get(t, srv, "/api/go-data/outputs-collections", nil)
	if want := `["outputs","favorites","collections/empty","collections/mine"]`; body != want {
		t.Errorf("collections: %s, want %s", body, want)
	}
	resp, body := get(t, srv, "/api/go-data/outputs-page/collections/mine?limit=1", nil)
	if resp.StatusCode != 200 {
		t.Fatalf("%d %s", resp.StatusCode, body)
	}
	var a struct {
		Items []struct {
			Text, Filename string
		} `json:"items"`
		Total int     `json:"total"`
		Next  *string `json:"next"`
	}
	if err := json.Unmarshal([]byte(body), &a); err != nil {
		t.Fatal(err)
	}
	if a.Total != 2 || len(a.Items) != 1 || a.Items[0].Text != "x" || a.Next == nil ||
		!strings.HasPrefix(a.Items[0].Filename, "api/webui-generations/collections/mine/") {
		t.Fatalf("%+v (next %v)", a, a.Next)
	}
	for path, want := range map[string]int{
		"/api/go-data/outputs-page/collections/.hidden": 404,
		"/api/go-data/outputs-page/collections%2fmine":  404,
		"/api/go-data/outputs-page/collections/nosuch":  200,
	} {
		if resp, body := get(t, srv, path, nil); resp.StatusCode != want {
			t.Errorf("%s: %d %q, want %d", path, resp.StatusCode, body, want)
		}
	}
}

// Every item that has a PNG next to its audio says where it is; images=1 lists
// only those, and the page is still filled (and the cursor still advances)
// when folders without one are skipped.
func TestOutputsPageImages(t *testing.T) {
	_, srv := outputsPageFixture(t)
	type answer struct {
		Items []struct {
			Text  string `json:"text"`
			Image string `json:"image"`
		} `json:"items"`
		Next *string `json:"next"`
	}
	get1 := func(q string) answer {
		_, body := get(t, srv, "/api/go-data/outputs-page/c"+q, nil)
		var a answer
		if err := json.Unmarshal([]byte(body), &a); err != nil {
			t.Fatalf("%s: %v\n%s", q, err, body)
		}
		return a
	}
	all := get1("")
	withImage := map[string]string{}
	for _, it := range all.Items {
		if it.Image != "" {
			withImage[it.Text] = it.Image
		}
	}
	if len(all.Items) != 5 || len(withImage) != 2 ||
		withImage["jul"] != "api/webui-generations/c/2024-07-01_10-00-00__e/2024-07-01_10-00-00__e.png" {
		t.Fatalf("items %+v, with image %v", all.Items, withImage)
	}
	only := get1("?images=1")
	if got := []string{only.Items[0].Text, only.Items[1].Text}; len(only.Items) != 2 || !slices.Equal(got, []string{"jul", "feb"}) || only.Next != nil {
		t.Fatalf("images=1: %+v next %v", only.Items, only.Next)
	}
	// One image per page: the second page starts after the first one's folder.
	first := get1("?images=1&limit=1")
	if len(first.Items) != 1 || first.Items[0].Text != "jul" || first.Next == nil {
		t.Fatalf("first page: %+v next %v", first.Items, first.Next)
	}
	second := get1("?images=1&limit=1&before=" + *first.Next)
	if len(second.Items) != 1 || second.Items[0].Text != "feb" {
		t.Fatalf("second page: %+v", second.Items)
	}
}

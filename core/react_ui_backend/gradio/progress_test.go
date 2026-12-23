package gradio

import (
	"io"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"
)

const testProgressID = "0123456789abcdef0123456789abcdef"

func readProgress(t *testing.T, front, id string) string {
	t.Helper()
	resp, err := http.Get(front + ProgressPath + "?id=" + id)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	return strings.TrimSpace(string(b))
}

// A running call's gr.Progress is readable under its id, not under another, and is gone with the call.
func TestProgressOfARunningCall(t *testing.T) {
	enginePollWas := enginePoll
	enginePoll = 5 * time.Millisecond
	defer func() { enginePoll = enginePollWas }()

	stub := newStubGradio(t)
	stub.script[1] = []string{
		`{"msg":"progress","event_id":"ev1","progress_data":[{"index":null,"length":null,"unit":null,"progress":0.25,"desc":"Loading"},{"index":3,"length":4,"unit":"steps","progress":null,"desc":null}]}`,
		"wait",
		stub.completed(`[{"path":"a.wav","url":"u"},{"rate":1},"outputs/x",null]`),
	}
	front := gradioFront(t, t.TempDir())

	req, err := http.NewRequest(http.MethodPost, front+"/api/gradio/mms", strings.NewReader(`{"text":"hi"}`))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set(ProgressHeader, testProgressID)
	answer := make(chan string, 1)
	go func() {
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			answer <- err.Error()
			return
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		answer <- string(b)
	}()
	release := sync.OnceFunc(func() { close(stub.release) })
	defer release() // also on a failure: the held stream would keep the test servers from closing

	const none = `{"running":false,"fraction":null,"desc":""}`
	want := `{"running":true,"fraction":0.75,"desc":"3/4 steps"}`
	got := ""
	for deadline := time.Now().Add(5 * time.Second); got != want; time.Sleep(5 * time.Millisecond) {
		if got = readProgress(t, front, testProgressID); time.Now().After(deadline) {
			t.Fatalf("progress: %s", got)
		}
	}
	for _, other := range []string{"ffffffffffffffffffffffffffffffff", "", "short"} {
		if got := readProgress(t, front, other); got != none {
			t.Fatalf("id %q: %s", other, got)
		}
	}
	release()
	select {
	case body := <-answer:
		// the answer is what it was without progress
		if !strings.Contains(body, `"folder_root":"outputs/x"`) || strings.Contains(body, "3/4") {
			t.Fatalf("answer: %s", body)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("no answer")
	}
	eventually := time.Now().Add(5 * time.Second)
	for readProgress(t, front, testProgressID) != none {
		if time.Now().After(eventually) {
			t.Fatal("the finished call's progress stays")
		}
		time.Sleep(5 * time.Millisecond)
	}
}

func TestProgressBoardLifetime(t *testing.T) {
	b := newProgressBoard()
	// clamped and cut; a second call under the same id starts clean
	report, done := b.start(testProgressID)
	v, _ := parseJSON([]byte(`[{"progress":7,"desc":"` + strings.Repeat("é", 300) + `"}]`))
	report(obj("progress_data", v))
	got := b.get(testProgressID)
	if got.Fraction == nil || *got.Fraction != 1 || len([]rune(got.Desc)) != maxProgressDesc {
		t.Fatalf("%+v", got)
	}
	report(obj("progress_data", nil)) // a status without progress keeps what there is
	if b.get(testProgressID).Fraction == nil {
		t.Fatal("progress lost")
	}
	_, done2 := b.start(testProgressID)
	if got := b.get(testProgressID); got.Fraction != nil || got.Desc != "" {
		t.Fatalf("not reset: %+v", got)
	}
	done()
	if !b.get(testProgressID).Running {
		t.Fatal("one call is still running")
	}
	done2()
	if b.get(testProgressID).Running || len(b.m) != 0 {
		t.Fatal("left behind")
	}
	var nilBoard *progressBoard
	r, d := nilBoard.start(testProgressID)
	r(nil)
	d()
}

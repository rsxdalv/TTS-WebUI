package openaiapi

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/rsxdalv/TTS-WebUI/core/internal/httpjson"
)

const streamRequest = `{"model":"mms","input":"hi","stream":true}`

// wavHeader is the open-size header the harness's wav_stream starts with.
const wavHeader = "RIFF\xff\xff\xff\xffWAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00\xc0\x5d\x00\x00\x80\xbb\x00\x00\x02\x00\x10\x00data\xff\xff\xff\xff"

// behind registers a fake engine with the given handler and returns the listener's
// speech address.
func behind(t *testing.T, h http.HandlerFunc) string {
	t.Helper()
	eng := httptest.NewServer(h)
	t.Cleanup(eng.Close)
	_, base := startWith(t, &cfg{doc: section("127.0.0.1", freePort(t), "")}, nil, 0)
	register(t, base, "mms", eng.URL, "")
	return base + "/v1/audio/speech"
}

// startAudio sends the headers and these bytes, flushed, as a streaming engine does.
func startAudio(w http.ResponseWriter, chunks ...string) {
	w.Header().Set("Content-Type", "audio/wav")
	w.WriteHeader(http.StatusOK)
	w.(http.Flusher).Flush()
	for _, c := range chunks {
		_, _ = io.WriteString(w, c)
		w.(http.Flusher).Flush()
	}
}

func TestAStreamThatFailsBeforeAnyAudioIsA502WithTheEnginesError(t *testing.T) {
	cases := map[string]struct {
		engine http.HandlerFunc
		want   string
	}{
		"the harness's HTTPException": {func(w http.ResponseWriter, _ *http.Request) {
			httpjson.Write(w, 500, map[string]any{"detail": "CUDA out of memory"})
		}, "CUDA out of memory"},
		"an OpenAI-shaped error": {func(w http.ResponseWriter, _ *http.Request) {
			apiError(w, 503, "server_error", "the model is not loaded")
		}, "the model is not loaded"},
		"a plain text error": {func(w http.ResponseWriter, _ *http.Request) {
			http.Error(w, "it broke", 500)
		}, "it broke"},
		"a 200 that ends empty": {func(w http.ResponseWriter, _ *http.Request) {
			startAudio(w)
		}, "no audio"},
		"a 200 that is cut off before the first byte": {func(w http.ResponseWriter, _ *http.Request) {
			startAudio(w)
			panic(http.ErrAbortHandler)
		}, "no audio"},
		"a WAV header and nothing else": {func(w http.ResponseWriter, _ *http.Request) {
			startAudio(w, wavHeader)
		}, "no audio"},
		"a WAV header and then a cut": {func(w http.ResponseWriter, _ *http.Request) {
			startAudio(w, wavHeader)
			panic(http.ErrAbortHandler)
		}, "no audio"},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			url := behind(t, c.engine)
			resp, err := http.Post(url, "application/json", strings.NewReader(streamRequest))
			if err != nil {
				t.Fatal(err)
			}
			defer resp.Body.Close()
			body, _ := io.ReadAll(resp.Body)
			if resp.StatusCode != 502 || !strings.Contains(string(body), c.want) ||
				!strings.Contains(string(body), `"error":{`) || !strings.Contains(string(body), `"type":"server_error"`) {
				t.Errorf("%d %q", resp.StatusCode, body)
			}
			if ct := resp.Header.Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
				t.Errorf("Content-Type %q", ct)
			}
			// The engine answered, so it is not forgotten.
			if code, _ := do(t, "POST", url, streamRequest, nil); code != 502 {
				t.Errorf("the second request: %d", code)
			}
		})
	}
}

func TestAnEnginesRefusalOfAStreamIsPassedOn(t *testing.T) {
	url := behind(t, func(w http.ResponseWriter, _ *http.Request) {
		httpjson.Write(w, 422, map[string]any{"detail": "speed is out of range"})
	})
	if code, body := do(t, "POST", url, streamRequest, nil); code != 422 || !strings.Contains(body, "out of range") {
		t.Errorf("%d %s", code, body)
	}
}

func TestAWorkingStreamIsNotHeldBack(t *testing.T) {
	hold := make(chan struct{})
	url := behind(t, func(w http.ResponseWriter, _ *http.Request) {
		startAudio(w, wavHeader, "pcm1")
		<-hold
		_, _ = io.WriteString(w, "pcm2")
	})
	got := make(chan string, 1)
	var resp *http.Response
	go func() {
		var err error
		resp, err = http.Post(url, "application/json", strings.NewReader(streamRequest))
		if err != nil {
			got <- err.Error()
			return
		}
		first := make([]byte, len(wavHeader)+4)
		_, _ = io.ReadFull(resp.Body, first)
		got <- string(first)
	}()
	select {
	case g := <-got:
		if g != wavHeader+"pcm1" {
			t.Errorf("first audio %q", g)
		}
	case <-time.After(3 * time.Second):
		close(hold)
		t.Fatal("the stream is buffered")
	}
	close(hold)
	defer resp.Body.Close()
	if rest, err := io.ReadAll(resp.Body); err != nil || string(rest) != "pcm2" {
		t.Errorf("rest %q %v", rest, err)
	}
}

func TestAStreamCutOffMidwayIsCutOffForTheClient(t *testing.T) {
	hold := make(chan struct{})
	url := behind(t, func(w http.ResponseWriter, _ *http.Request) {
		startAudio(w, wavHeader, "pcm1")
		<-hold
		panic(http.ErrAbortHandler)
	})
	resp, err := http.Post(url, "application/json", strings.NewReader(streamRequest))
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	first := make([]byte, len(wavHeader)+4)
	if _, err := io.ReadFull(resp.Body, first); err != nil {
		t.Fatal(err)
	}
	close(hold)
	rest, err := io.ReadAll(resp.Body)
	if resp.StatusCode != 200 || err == nil {
		t.Errorf("a cut stream must not look complete: %d %q %v", resp.StatusCode, rest, err)
	}
}

func TestAClientThatGivesUpDoesNotDropTheEnginesRegistration(t *testing.T) {
	for name, body := range map[string]string{"whole answer": `{"model":"mms","input":"hi"}`, "stream": streamRequest} {
		t.Run(name, func(t *testing.T) {
			asked, gone := make(chan struct{}), make(chan struct{})
			eng := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
				_, _ = io.Copy(io.Discard, r.Body) // only then does the server notice a hang-up
				close(asked)
				<-r.Context().Done() // still generating when the client leaves
				close(gone)
			}))
			t.Cleanup(eng.Close)
			s, base := startWith(t, &cfg{doc: section("127.0.0.1", freePort(t), "")}, nil, 0)
			register(t, base, "mms", eng.URL, "")

			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			req, _ := http.NewRequestWithContext(ctx, "POST", base+"/v1/audio/speech", strings.NewReader(body))
			done := make(chan struct{})
			go func() {
				defer close(done)
				if resp, err := http.DefaultClient.Do(req); err == nil {
					resp.Body.Close()
				}
			}()
			<-asked
			cancel()
			<-done
			<-gone
			// The listener's error handling runs just after the engine sees the hang-up.
			time.Sleep(200 * time.Millisecond)
			if _, ok := s.Registry().Get("mms"); !ok {
				t.Error("the engine was forgotten although only the client left")
			}
		})
	}
}

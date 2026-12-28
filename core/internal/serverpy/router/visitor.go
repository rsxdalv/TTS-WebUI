package router

import (
	"bytes"
	"io"
	"mime"
	"net/http"
	"strings"

	"github.com/rsxdalv/TTS-WebUI/core/internal/share"
)

// A share-link visitor's browser is on one qURL host name and the connector
// forwards another. Gradio builds absolute file addresses from the forwarded
// one, which the browser cannot load. So in what a visitor gets, addresses on
// that host lose their scheme and host: "https://c-x.qurl.site/pkg/f" becomes
// "/pkg/f", which the browser resolves on the host it is on. Only answers
// change; the upstream is sent the same Host, Origin and X-Forwarded headers
// as before.

// visitorRequest asks the upstream for an answer that can be rewritten.
func visitorRequest(out *http.Request) {
	// Gradio compresses its scripts and styles; those hold no address and are
	// worth compressing on the way to a visitor.
	if p := out.URL.Path; strings.Contains(p, "/assets/") || strings.Contains(p, "/static/") {
		return
	}
	out.Header.Del("Accept-Encoding")
}

// hostRelative rewrites a response for a share-link visitor.
func hostRelative(res *http.Response) error {
	if !share.IsVisitor(res.Request.Context()) || res.StatusCode == http.StatusSwitchingProtocols {
		return nil
	}
	// The Host sent upstream; Gradio writes it in lower case.
	host := res.Request.Host
	origins := [][]byte{[]byte("https://" + host), []byte("http://" + host)}
	if low := strings.ToLower(host); low != host {
		origins = append(origins, []byte("https://"+low), []byte("http://"+low))
	}
	if loc := res.Header.Get("Location"); loc != "" {
		for _, o := range origins {
			if rest, ok := strings.CutPrefix(loc, string(o)); ok && (rest == "" || strings.ContainsRune("/?#", rune(rest[0]))) {
				if !strings.HasPrefix(rest, "/") {
					rest = "/" + rest
				}
				res.Header.Set("Location", rest)
				break
			}
		}
	}
	// Files (".../file=...") are the user's own and go as they are, ranges and
	// all.
	if strings.Contains(res.Request.URL.Path, "/file=") || res.StatusCode == http.StatusPartialContent ||
		res.Header.Get("Content-Encoding") != "" || !holdsAddresses(res.Header.Get("Content-Type")) {
		return nil
	}
	res.Body = &replacer{src: res.Body, old: origins}
	res.ContentLength = -1
	res.Header.Del("Content-Length")
	res.Header.Del("ETag")
	return nil
}

// holdsAddresses reports whether a response of this type can carry addresses a
// page will load: the page itself, API answers and the live update stream.
func holdsAddresses(contentType string) bool {
	t, _, err := mime.ParseMediaType(contentType)
	if err != nil {
		return false
	}
	return t == "text/html" || t == "text/event-stream" || t == "application/json" || strings.HasSuffix(t, "+json")
}

// replacer removes every occurrence of old from a stream as it passes. It holds
// back only an ending that could be the start of one, so a live update is not
// delayed.
type replacer struct {
	src   io.ReadCloser
	old   [][]byte
	ready []byte // rewritten, not yet read
	held  []byte // the possible start of a match
	chunk [32 << 10]byte
	err   error
}

func (r *replacer) Read(p []byte) (int, error) {
	for len(r.ready) == 0 && r.err == nil {
		n, err := r.src.Read(r.chunk[:])
		b := append(r.held, r.chunk[:n]...)
		for _, o := range r.old {
			b = bytes.ReplaceAll(b, o, nil)
		}
		keep := 0
		if err == nil {
			keep = r.partial(b)
		}
		r.ready, r.held = b[:len(b)-keep], bytes.Clone(b[len(b)-keep:])
		r.err = err
	}
	if len(r.ready) == 0 {
		return 0, r.err
	}
	n := copy(p, r.ready)
	r.ready = r.ready[n:]
	return n, nil
}

// partial is the length of the longest ending of b that begins an old.
func (r *replacer) partial(b []byte) int {
	longest := 0
	for _, o := range r.old {
		for n := min(len(o)-1, len(b)); n > longest; n-- {
			if bytes.HasSuffix(b, o[:n]) {
				longest = n
				break
			}
		}
	}
	return longest
}

func (r *replacer) Close() error { return r.src.Close() }

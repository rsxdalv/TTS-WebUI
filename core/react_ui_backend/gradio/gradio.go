// Package gradio is the client side of the engines' Gradio apps: the routes /api/gradio/<name> and
// /api/gradio-file-proxy/, and the same calls in process (Engines). react_ui_backend mounts it.
package gradio

// Port of frontend/src/pages/api/gradio/[name].tsx: POST /api/gradio/<name>
// calls the named Gradio endpoint and answers with the mapped result.
//
// The original's quirks are kept on purpose, because the UI depends on the
// exact responses: a thrown error answers 500 "Internal Server Error", and the
// cases where the original never answers (see errHang) never answer here.
//
// Deliberate differences, recorded in tts-comms/B6.md:
//   - getFile refuses paths outside frontend/public (CONTRACTS.md section 9).
//   - Names inherited from Object.prototype ("constructor", "toString", ...)
//     are 404 here; in the original they call prototype methods.
//   - The Gradio heartbeat stream closes when the request ends.

import (
	"compress/gzip"
	"compress/zlib"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"unicode/utf16"

	"github.com/rsxdalv/TTS-WebUI/core/react_ui_backend/jsjson"
)

// Deps is what the routes of this package need from the server.
type Deps struct {
	// Root is the absolute install root.
	Root string
	// Auth is user:password for Gradio, or empty.
	Auth string
	// Core reaches the launcher's control API.
	Core Launcher
	// Files is how Gradio's result files reach the browser.
	Files *FileModeSetting
	// Lookup reads a setting: the process environment, then the env files. Nil is the process environment.
	Lookup func(string) string
}

// NewRoute answers POST /api/gradio/{name}, and GET ProgressPath for those calls.
func NewRoute(d Deps) http.Handler {
	return &gradioRoute{
		progress:  newProgressBoard(),
		core:      d.Core,
		auth:      d.Auth,
		files:     d.Files,
		publicDir: filepath.Join(d.Root, "frontend", "public"),
		root:      d.Root,
	}
}

type gradioRoute struct {
	backend   string   // set on a per-call copy: the engine's address
	engine    string   // set on a per-call copy: the package whose process answers
	core      Launcher // for engines that own an api name (gradio_engines.go)
	auth      string
	files     *FileModeSetting // how result file URLs are written (gradio_file_modes.go)
	progress  *progressBoard   // the running calls' gr.Progress (progress.go)
	publicDir string
	root      string // the install folder (gradio_open_folders.go)
}

// bodyLimit is Next's default API body limit, "1mb".
const bodyLimit = 1 << 20

func (g *gradioRoute) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet && r.URL.Path == ProgressPath {
		g.progress.serve(w, r)
		return
	}
	body, apiErr := parseNextBody(r)
	if apiErr != nil {
		// Node keeps reading an unread body, so the browser can finish
		// sending and read the answer. Go would reset the connection.
		_, _ = io.Copy(io.Discard, io.LimitReader(r.Body, 256<<20))
		sendNextError(w, apiErr.status, apiErr.message)
		return
	}

	name := r.PathValue("name")
	fn, ok := gradioEndpoints[name]
	if !ok {
		writeNextJSON(w, r, http.StatusNotFound, obj("data", obj("error", "Not found")))
		return
	}

	parsed := body
	if s, ok := body.(string); ok && s != "" {
		v, err := parseJSON([]byte(s))
		if err != nil {
			sendNextError(w, http.StatusInternalServerError, "Internal Server Error")
			return
		}
		parsed = v
	}

	report, done := g.progress.start(r.Header.Get(ProgressHeader))
	defer done()

	// Like Node, the call to Gradio keeps running if the browser leaves.
	route := g
	if pkg, owned := engineOwners[name]; owned {
		backend, err := engineBackend(context.WithoutCancel(r.Context()), g.core, pkg, true)
		if err != nil {
			// There is no Gradio host to fall back to: an api name is answered by its engine or not at all.
			if errors.Is(err, errNotEngine) {
				err = fmt.Errorf("%s is not installed as an engine", pkg)
			}
			slog.Warn("gradio route: engine", "name", name, "pkg", pkg, "err", err)
			writeNextJSON(w, r, http.StatusBadGateway, obj("data", obj("error", err.Error())))
			return
		}
		cp := *g
		cp.backend, cp.engine = backend, pkg
		route = &cp
	}
	call := &gradioCall{route: route, ctx: context.WithoutCancel(r.Context()), selfHost: r.Host, report: report}
	result, err := fn(call, parsed)
	switch {
	case err == nil:
		writeNextJSON(w, r, http.StatusOK, result)
	case errors.Is(err, errHang):
		<-r.Context().Done()
	default:
		slog.Warn("gradio route", "name", name, "err", err)
		if route.engine != "" {
			tail := logEngineTail(call.ctx, route.core, route.engine)
			// A header, not a body: the built-in pages parse whatever body they get as a result.
			if msg := engineErrorMessage(err, tail); msg != "" {
				w.Header().Set("X-Engine-Error", url.PathEscape(msg))
			}
		}
		sendNextError(w, http.StatusInternalServerError, "Internal Server Error")
	}
}

// --- Next.js API behaviour ---

type nextAPIError struct {
	status  int
	message string
}

// parseNextBody is Next's API body parser: JSON for application/json,
// form fields for urlencoded bodies, and the raw text for anything else.
func parseNextBody(r *http.Request) (any, *nextAPIError) {
	mediaType, params, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if r.Header.Get("Content-Type") == "" || err != nil {
		mediaType, params = "text/plain", map[string]string{}
	}
	charset := strings.ToLower(params["charset"])
	switch charset {
	case "", "utf-8", "utf8", "us-ascii", "ascii":
	default:
		return nil, &nextAPIError{400, "Invalid body"}
	}
	tooLarge := &nextAPIError{413, "Body exceeded 1mb limit"}
	if r.ContentLength > bodyLimit {
		return nil, tooLarge
	}
	raw, err := io.ReadAll(io.LimitReader(r.Body, bodyLimit+1))
	if err != nil {
		return nil, &nextAPIError{400, "Invalid body"}
	}
	if len(raw) > bodyLimit {
		return nil, tooLarge
	}
	text := strings.ToValidUTF8(string(raw), "�")

	switch mediaType {
	case "application/json", "application/ld+json":
		if text == "" {
			return jsjson.NewObject(), nil
		}
		v, err := parseJSON([]byte(text))
		if err != nil {
			return nil, &nextAPIError{400, "Invalid JSON"}
		}
		return v, nil
	case "application/x-www-form-urlencoded":
		return decodeQueryString(text), nil
	}
	return text, nil
}

// decodeQueryString is Node's querystring.decode.
func decodeQueryString(s string) *jsjson.Object {
	out := jsjson.NewObject()
	if s == "" {
		return out
	}
	for i, pair := range strings.Split(s, "&") {
		if i >= 1000 {
			break
		}
		if pair == "" {
			continue
		}
		k, v, _ := strings.Cut(pair, "=")
		key, value := unescapeQuery(k), unescapeQuery(v)
		switch existing := out.Get(key).(type) {
		case jsjson.UndefinedType:
			out.Set(key, value)
		case []any:
			out.Set(key, append(existing, value))
		default:
			out.Set(key, []any{existing, value})
		}
	}
	return out
}

func unescapeQuery(s string) string {
	if u, err := url.QueryUnescape(s); err == nil {
		return u
	}
	return strings.ReplaceAll(s, "+", " ")
}

// writeNextJSON is res.status(code).json(v) as the original Next route sent it:
// with its ETag (and 304 when the browser already has it), compressed from
// 1 KB up.
func writeNextJSON(w http.ResponseWriter, r *http.Request, code int, v any) {
	h := w.Header()
	h.Set("Content-Type", "application/json; charset=utf-8")
	h.Set("Vary", "Accept-Encoding")
	text, ok := stringifyJSON(v)
	if !ok {
		w.WriteHeader(code) // res.end() with no body
		return
	}
	etag := ETag(text)
	h["ETag"] = []string{etag} // Next's spelling; Set would send "Etag"
	if ETagFresh(r.Header, etag) {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	if len(text) >= 1024 && r.Method != http.MethodHead {
		if enc := NegotiateEncoding(r.Header.Get("Accept-Encoding")); enc != "" {
			h.Set("Content-Encoding", enc)
			w.WriteHeader(code)
			var zw io.WriteCloser
			if enc == "gzip" {
				zw = gzip.NewWriter(w)
			} else {
				zw = zlib.NewWriter(w)
			}
			_, _ = io.WriteString(zw, text)
			_ = zw.Close()
			return
		}
	}
	h.Set("Content-Length", fmt.Sprint(len(text)))
	w.WriteHeader(code)
	_, _ = io.WriteString(w, text)
}

// ETag is generateETag from next/dist/server/lib/etag.js: FNV-1a 52 over
// the UTF-16 code units, then the length, both in base 36.
func ETag(s string) string {
	units := utf16.Encode([]rune(s))
	var v0, v1, v2, v3 uint64 = 0x2325, 0x8422, 0x9ce4, 0xcbf2
	for _, u := range units {
		v0 ^= uint64(u)
		t0 := v0 * 435
		t1 := v1 * 435
		t2 := v2 * 435
		t3 := v3 * 435
		t2 += v0 << 8
		t3 += v1 << 8
		t1 += t0 >> 16
		v0 = t0 & 65535
		t2 += t1 >> 16
		v1 = t1 & 65535
		v3 = (t3 + (t2 >> 16)) & 65535
		v2 = t2 & 65535
	}
	hash := (v3&15)*281474976710656 + v2*4294967296 + v1*65536 + (v0 ^ (v3 >> 4))
	return `"` + strconv.FormatUint(hash, 36) + strconv.FormatInt(int64(len(units)), 36) + `"`
}

// ETagFresh is the `fresh` package's If-None-Match check.
func ETagFresh(h http.Header, etag string) bool {
	noneMatch := h.Get("If-None-Match")
	if noneMatch == "" {
		return false
	}
	if cc := h.Get("Cache-Control"); strings.Contains(cc, "no-cache") {
		return false
	}
	if strings.TrimSpace(noneMatch) == "*" {
		return true
	}
	for _, tag := range strings.Split(noneMatch, ",") {
		tag = strings.TrimSpace(tag)
		if tag == etag || tag == "W/"+etag || "W/"+tag == etag {
			return true
		}
	}
	return false
}

// NegotiateEncoding picks gzip or deflate as the compression middleware does:
// the highest quality wins, ties go to gzip, then deflate.
func NegotiateEncoding(accept string) string {
	best, bestQ := "", 0.0
	for _, enc := range []string{"gzip", "deflate"} {
		q := 0.0
		for _, part := range strings.Split(accept, ",") {
			name, params, _ := strings.Cut(strings.TrimSpace(part), ";")
			if !strings.EqualFold(strings.TrimSpace(name), enc) && strings.TrimSpace(name) != "*" {
				continue
			}
			pq := 1.0
			if k, v, ok := strings.Cut(strings.TrimSpace(params), "="); ok && strings.TrimSpace(k) == "q" {
				if f, err := strconv.ParseFloat(strings.TrimSpace(v), 64); err == nil {
					pq = f
				}
			}
			if pq > q {
				q = pq
			}
		}
		if q > bestQ {
			best, bestQ = enc, q
		}
	}
	return best
}

// sendNextError is Next's sendError: the message is the whole body, sent
// chunked and without a Content-Type.
func sendNextError(w http.ResponseWriter, code int, message string) {
	w.Header()["Content-Type"] = nil // stop Go from sniffing one
	w.WriteHeader(code)
	if f, ok := w.(http.Flusher); ok {
		f.Flush()
	}
	_, _ = io.WriteString(w, message)
}

// --- one call ---

type gradioCall struct {
	route *gradioRoute
	ctx   context.Context
	// selfHost is the Host of the request: the origin the UI was served from.
	// getFile may fetch it (see gradio_fetch_guard.go).
	selfHost string
	// report takes each status message, for its progress; nil outside the route.
	report func(msg *jsjson.Object)
}

func (c *gradioCall) observe(e gradioEvent) {
	if c.report != nil && e.kind == "status" {
		c.report(e.msg)
	}
}

func (c *gradioCall) connect() (*gradioClient, error) {
	var auth []string
	if c.route.auth != "" {
		auth = strings.Split(c.route.auth, ":")
	}
	return connectGradio(c.ctx, c.route.backend, auth)
}

// gradioPredict connects, predicts and proxies file URLs in the result.
func (c *gradioCall) gradioPredict(endpoint string, data any) (any, error) {
	client, err := c.connect()
	if err != nil {
		return nil, errReject{err.Error()}
	}
	defer client.close()

	var result *jsjson.Object
	dataReturned, statusComplete := false, false
	var outcome error = errHang
	_, err = client.submit(c.ctx, endpoint, data, func(e gradioEvent) bool {
		c.observe(e)
		switch e.kind {
		case "data":
			dataReturned = true
			result = e.msg
		case "status":
			if e.stage == "error" {
				outcome = errReject{e.msg}
				return true
			}
			if e.stage == "complete" {
				statusComplete = true
				if dataReturned {
					outcome = nil
					return true
				}
			}
		}
		return false
	})
	if err != nil {
		var thrown errSubmitThrow
		if errors.As(err, &thrown) {
			// The original's client throws inside a Promise executor: no answer.
			slog.Warn("gradio predict: the client threw, so this call never answers", "endpoint", endpoint, "backend", c.route.backend, "err", thrown)
			return nil, errHang
		}
		return nil, err
	}
	_ = statusComplete
	if outcome != nil {
		if errors.Is(outcome, errHang) {
			slog.Warn("gradio predict: the stream ended without a result, so this call never answers", "endpoint", endpoint, "backend", c.route.backend)
		}
		return nil, outcome
	}
	return proxyGradioFilesInResult(result, c.route.backend, c.route.engine, c.route.files.Mode())
}

// gradioSubmitAll is gradioSubmit followed by Array__fromAsync: every data
// event until the job closes, each copied through JSON.
func (c *gradioCall) gradioSubmitAll(endpoint string, data any) ([]any, error) {
	client, err := c.connect()
	if err != nil {
		return nil, errReject{err.Error()}
	}
	defer client.close()

	var events []any
	closed, err := client.submit(c.ctx, endpoint, data, func(e gradioEvent) bool {
		c.observe(e)
		if e.kind == "data" {
			s, _ := stringifyJSON(e.msg)
			v, _ := parseJSON([]byte(s))
			events = append(events, v)
		}
		return false
	})
	if err != nil {
		var thrown errSubmitThrow
		if errors.As(err, &thrown) {
			return nil, errReject{thrown.Error()}
		}
		return nil, err
	}
	if !closed {
		return nil, errHang
	}
	return events, nil
}

// proxyGradioFilesInResult rewrites Gradio file URLs to /api/gradio-file-proxy/.
func proxyGradioFilesInResult(result any, backend, engine, mode string) (any, error) {
	view, err := objectView(result)
	if err != nil {
		return nil, err
	}
	out := view.Clone()
	data, ok := out.Get("data").([]any)
	if !ok {
		return out, nil
	}
	mapped := make([]any, len(data))
	for i, d := range data {
		if mapped[i], err = proxyGradioFile(d, backend, engine, mode); err != nil {
			return nil, err
		}
	}
	out.Set("data", mapped)
	return out, nil
}

// proxyGradioFile is backend-utils/proxyGradioFile.tsx, with one difference. The original read .url of every output, so an output
// that is null (an engine output it did not fill: Bark's encodec_decode answers [audio, null]) made the whole call a 500
// ("Cannot read properties of null"). A null has no file to proxy and is passed on as it is.
func proxyGradioFile(d any, backend, engine, mode string) (any, error) {
	switch d.(type) {
	case nil:
		return nil, nil
	case *jsjson.Object, []any:
	default:
		return d, nil
	}
	u, err := prop(d, "url")
	if err != nil {
		return nil, err
	}
	s, ok := u.(string)
	if !ok || !strings.HasPrefix(s, backend) {
		return d, nil
	}
	copied, _ := objectView(d)
	copied = copied.Clone()
	// Proxy mode (and the others when they cannot apply): /api/gradio-file-proxy/...
	// See gradio_file_modes.go.
	copied.Set("url", strings.Replace(s, backend, fileURLPrefix(mode, backend, engine), 1))
	return copied, nil
}

// getFile is backend-utils/getFile.tsx: a URL is fetched, anything else is
// read from frontend/public.
func (c *gradioCall) getFile(file any) (any, error) {
	if !isTruthy(file) {
		return nil, nil
	}
	name, ok := file.(string)
	if !ok {
		return nil, typeError("file.startsWith is not a function")
	}
	if strings.HasPrefix(name, "http") || strings.HasPrefix(name, "data") {
		return c.readFromURL(name)
	}
	return c.readFromDisk(name)
}

func (c *gradioCall) readFromDisk(name string) (any, error) {
	base, err := filepath.Abs(c.route.publicDir)
	if err != nil {
		return nil, err
	}
	target := filepath.Join(base, name)
	if rel, err := filepath.Rel(base, target); err != nil || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return nil, fmt.Errorf("refusing to read %q outside frontend/public", name)
	}
	data, err := os.ReadFile(target)
	if err != nil {
		return nil, err
	}
	return jsBuffer{data: data, name: uploadName(filepath.Base(target))}, nil
}

func (c *gradioCall) readFromURL(raw string) (any, error) {
	if strings.HasPrefix(raw, "data:") {
		data, err := decodeDataURL(raw)
		if err != nil {
			return nil, err
		}
		return jsBlob{data: data}, nil
	}
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return nil, fmt.Errorf("fetch failed: invalid URL %q", raw)
	}
	req, err := http.NewRequestWithContext(c.ctx, http.MethodGet, raw, nil)
	if err != nil {
		return nil, err
	}
	resp, err := fileFetchClient(c.selfHost, c.route.backend).Do(req)
	if err != nil {
		return nil, fmt.Errorf("fetch failed: %w", err)
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	return jsBlob{data: data, name: uploadName(path.Base(u.Path))}, nil
}

// uploadName is the name a file is uploaded under: the last part of a path, without anything that could be read as a path or
// markup, and not absurdly long. "" (or ".", "/") is no name, and the upload then calls the file "blob".
func uploadName(name string) string {
	name = strings.Map(func(r rune) rune {
		if r < 0x20 || r == 0x7f || r == '"' || r == '\\' || r == '/' {
			return -1
		}
		return r
	}, name)
	name = strings.TrimSpace(name)
	if name == "." || name == ".." {
		return ""
	}
	if len(name) > 200 {
		name = name[len(name)-200:]
	}
	return name
}

// decodeDataURL decodes data:[<mediatype>][;base64],<data>.
func decodeDataURL(raw string) ([]byte, error) {
	header, payload, ok := strings.Cut(strings.TrimPrefix(raw, "data:"), ",")
	if !ok {
		return nil, errors.New("fetch failed: invalid data URL")
	}
	if strings.HasSuffix(strings.ToLower(strings.TrimSpace(header)), ";base64") {
		cleaned := strings.Map(func(r rune) rune {
			if r == ' ' || r == '\t' || r == '\n' || r == '\r' || r == '\f' {
				return -1
			}
			return r
		}, payload)
		if dec, err := url.PathUnescape(cleaned); err == nil {
			cleaned = dec
		}
		data, err := base64.StdEncoding.DecodeString(padBase64(cleaned))
		if err != nil {
			return nil, errors.New("fetch failed: invalid base64")
		}
		return data, nil
	}
	dec, err := url.PathUnescape(payload)
	if err != nil {
		return nil, errors.New("fetch failed: invalid data URL")
	}
	return []byte(dec), nil
}

func padBase64(s string) string {
	if m := len(s) % 4; m != 0 {
		s += strings.Repeat("=", 4-m)
	}
	return s
}

// --- helpers mirroring the JavaScript in [name].tsx ---

// field reads a destructured parameter, like ({ name }) => ...
func field(params any, name string) (any, error) {
	view, err := objectView(params)
	if err != nil {
		return nil, err
	}
	return view.Get(name), nil
}

// rest is the ...params of a destructuring pattern.
func rest(params any, exclude ...string) (*jsjson.Object, error) {
	view, err := objectView(params)
	if err != nil {
		return nil, err
	}
	out := jsjson.NewObject()
	for _, k := range view.OwnKeys() {
		skip := false
		for _, e := range exclude {
			if k == e {
				skip = true
			}
		}
		if !skip {
			out.Set(k, view.Get(k))
		}
	}
	return out, nil
}

// destructure is const [a, b, ...] = v for an iterable v.
func destructure(v any, n int) ([]any, error) {
	out := make([]any, n)
	for i := range out {
		out[i] = undefined
	}
	switch t := v.(type) {
	case []any:
		copy(out, t)
	case string:
		units := utf16Units(t)
		for i := 0; i < n && i < len(units); i++ {
			out[i] = units[i]
		}
	case nil, jsjson.UndefinedType:
		return nil, typeError("%s is not iterable", jsTypeName(v))
	default:
		return nil, typeError("object is not iterable")
	}
	return out, nil
}

// resultData is result?.data for a predict result.
func resultData(result any) any { return optProp(result, "data") }

// first is result?.data[0].
func first(result any) (any, error) { return index(resultData(result), 0) }

func (c *gradioCall) resolveFileParams(params any) (*jsjson.Object, error) {
	view, err := objectView(params)
	if err != nil {
		return nil, err
	}
	out := jsjson.NewObject()
	for _, k := range view.OwnKeys() {
		v := view.Get(k)
		if _, isObject := v.(*jsjson.Object); isObject || v == nil {
			typ, err := prop(v, "__type")
			if err != nil {
				return nil, err
			}
			if typ == "local_cache_file" {
				path, _ := prop(v, "path")
				if v, err = c.getFile(path); err != nil {
					return nil, err
				}
			}
		}
		out.Set(k, v)
	}
	return out, nil
}

type mapFn func(any) (any, error)

func identity(v any) (any, error) { return v, nil }

func extractChoicesAt(i int) mapFn {
	return func(result any) (any, error) {
		update, err := first(result)
		if err != nil {
			return nil, err
		}
		choices, err := field(update, "choices")
		if err != nil {
			return nil, err
		}
		list, ok := choices.([]any)
		if !ok {
			return nil, typeError("choices.map is not a function")
		}
		out := make([]any, len(list))
		for j, x := range list {
			if out[j], err = index(x, i); err != nil {
				return nil, err
			}
		}
		return out, nil
	}
}

var getChoices = extractChoicesAt(0)

// getChoiceValues is for a list whose choices are [label, value] pairs and whose request names the value.
var getChoiceValues = extractChoicesAt(1)

func dataOf(result any) (any, error) { return resultData(result), nil }

func firstOf(result any) (any, error) { return first(result) }

type endpointFn func(c *gradioCall, params any) (any, error)

func simpleOutputMap(result any) (any, error) {
	parts, err := destructure(resultData(result), 3)
	if err != nil {
		return nil, err
	}
	return obj("audio", parts[0], "metadata", parts[1], "folder_root", parts[2]), nil
}

func simpleEndpoint(endpoint string) endpointFn {
	return func(c *gradioCall, params any) (any, error) {
		result, err := c.gradioPredict(endpoint, params)
		if err != nil {
			return nil, err
		}
		return simpleOutputMap(result)
	}
}

func passThrough(endpoint string) endpointFn {
	return func(c *gradioCall, params any) (any, error) {
		return c.gradioPredict(endpoint, params)
	}
}

func resolvedPassThrough(endpoint string, m mapFn) endpointFn {
	return func(c *gradioCall, params any) (any, error) {
		resolved, err := c.resolveFileParams(params)
		if err != nil {
			return nil, err
		}
		result, err := c.gradioPredict(endpoint, resolved)
		if err != nil {
			return nil, err
		}
		return m(result)
	}
}

func resolvedPassThroughWithParamsLoopback(endpoint string, m mapFn) endpointFn {
	return func(c *gradioCall, params any) (any, error) {
		resolved, err := c.resolveFileParams(params)
		if err != nil {
			return nil, err
		}
		result, err := c.gradioPredict(endpoint, resolved)
		if err != nil {
			return nil, err
		}
		mapped, err := m(result)
		if err != nil {
			return nil, err
		}
		out, err := objectView(mapped)
		if err != nil {
			out = jsjson.NewObject()
		}
		out = out.Clone()
		out.Set("metadata", params)
		return out, nil
	}
}

// fields reads several destructured parameters at once.
func fields(params any, names ...string) (map[string]any, error) {
	view, err := objectView(params)
	if err != nil {
		return nil, err
	}
	out := map[string]any{}
	for _, n := range names {
		out[n] = view.Get(n)
	}
	return out, nil
}

// musicgenMelody is the melody a request names: an extension page's audio input holds a local_cache_file ({__type, path}), the
// built-in page sends the address itself.
func musicgenMelody(melody any) any {
	if o, ok := melody.(*jsjson.Object); ok && o.Get("__type") == "local_cache_file" {
		return o.Get("path")
	}
	return melody
}

// musicgenAnswerModelName: the answer's metadata names the model `model`, the request `model_name`. Say both, so "use parameters"
// (which copies the metadata into a page's settings) restores the model.
func musicgenAnswerModelName(out any) {
	if o, ok := out.(*jsjson.Object); ok {
		if m, ok := o.Get("metadata").(*jsjson.Object); ok && m.Has("model") && !m.Has("model_name") {
			m.Set("model_name", m.Get("model"))
		}
	}
}

func musicgen(c *gradioCall, params any) (any, error) {
	f, err := fields(params, "melody", "model")
	if err != nil {
		return nil, err
	}
	others, _ := rest(params, "melody", "model")
	melody := musicgenMelody(f["melody"])
	melodyBlob, err := c.getFile(melody)
	if err != nil {
		return nil, err
	}
	data := obj("melody", melodyBlob, "model_name", f["model"])
	spread(data, others)
	result, err := c.gradioPredict("/musicgen", data)
	if err != nil {
		return nil, err
	}
	out, err := simpleOutputMap(result)
	if err != nil {
		return nil, err
	}
	musicgenAnswerModelName(out)
	return out, nil
}

func stableAudioGenerate(c *gradioCall, params any) (any, error) {
	f, err := fields(params, "init_audio", "text")
	if err != nil {
		return nil, err
	}
	others, _ := rest(params, "init_audio", "text")
	exampleAudio, err := c.getFile(f["init_audio"])
	if err != nil {
		return nil, err
	}
	data := obj("prompt", f["text"], "init_audio", exampleAudio)
	spread(data, others)
	result, err := c.gradioPredict("/stable_audio_generate", data)
	if err != nil {
		return nil, err
	}
	parts, err := destructure(resultData(result), 2)
	if err != nil {
		return nil, err
	}
	return obj("audio", parts[0], "gallery", parts[1]), nil
}

// noInputFirst calls an engine endpoint that takes no input (a page's call sends all of its settings, which the endpoint must not
// see) and answers its first output.
func noInputFirst(endpoint string) endpointFn {
	return func(c *gradioCall, params any) (any, error) {
		result, err := c.gradioPredict(endpoint, []any{})
		if err != nil {
			return nil, err
		}
		return first(result)
	}
}

// stableAudioDownload fetches a model with the engine's own downloader (config and checkpoint only). Its failures, the gated
// repository's explanation included, come back as the call's error, which a page shows.
func stableAudioDownload(c *gradioCall, params any) (any, error) {
	f, err := fields(params, "repo", "token")
	if err != nil {
		return nil, err
	}
	result, err := c.gradioPredict("/stable_audio_model_download", []any{f["repo"], f["token"]})
	if err != nil {
		return nil, err
	}
	return first(result)
}

// stableAudioLoadModel loads a downloaded Stable Audio model in the engine and answers the engine's status (what is loaded,
// the window and the sampler settings the model wants), so the page can apply them in the same click.
func stableAudioLoadModel(c *gradioCall, params any) (any, error) {
	f, err := fields(params, "model", "half")
	if err != nil {
		return nil, err
	}
	result, err := c.gradioPredict("/stable_audio_load_model", []any{f["model"], f["half"]})
	if err != nil {
		return nil, err
	}
	parts, err := destructure(resultData(result), 2)
	if err != nil {
		return nil, err
	}
	return parts[1], nil
}

func barkVoiceTokenizerLoad(c *gradioCall, params any) (any, error) {
	f, err := fields(params, "tokenizer", "use_gpu")
	if err != nil {
		return nil, err
	}
	result, err := c.gradioPredict("/bark_voice_tokenizer_load", []any{f["tokenizer"], f["use_gpu"]})
	if err != nil {
		return nil, err
	}
	return resultData(result), nil
}

func barkVoiceGenerate(c *gradioCall, params any) (any, error) {
	f, err := fields(params, "audio", "use_gpu")
	if err != nil {
		return nil, err
	}
	audioBlob, err := c.getFile(f["audio"])
	if err != nil {
		return nil, err
	}
	result, err := c.gradioPredict("/bark_voice_generate", []any{audioBlob, f["use_gpu"]})
	if err != nil {
		return nil, err
	}
	parts, err := destructure(resultData(result), 2)
	if err != nil {
		return nil, err
	}
	return obj("filename", parts[0], "preview", parts[1]), nil
}

func bark(c *gradioCall, params any) (any, error) {
	names := []string{"seed", "text", "burn_in_prompt", "text_temp", "waveform_temp", "max_length",
		"history_prompt", "history_prompt_semantic", "long_prompt_radio", "long_prompt_history_radio"}
	f, err := fields(params, names...)
	if err != nil {
		return nil, err
	}
	data := jsjson.NewObject()
	for _, n := range names {
		data.Set(n, f[n])
	}
	result, err := c.gradioPredict("/bark", data)
	if err != nil {
		return nil, err
	}
	parts, err := destructure(resultData(result), 4)
	if err != nil {
		return nil, err
	}
	audio := jsjson.NewObject()
	if parts[0] != nil && parts[0] != undefined {
		view, _ := objectView(parts[0])
		audio = view.Clone()
	}
	audioURL, err := prop(parts[0], "url")
	if err != nil {
		return nil, err
	}
	audio.Set("data", audioURL)
	out := obj("audio", audio, "npz", parts[1], "metadata", parts[2], "folder_root", parts[3])
	barkAnswerStateNames(out)
	return out, nil
}

func barkFavorite(c *gradioCall, params any) (any, error) {
	folderRoot, err := field(params, "folder_root")
	if err != nil {
		return nil, err
	}
	result, err := c.gradioPredict("/bark_favorite", []any{folderRoot})
	if err != nil {
		return nil, err
	}
	return resultData(result), nil
}

// tortoise calls the engine's /generate_tortoise (tts_webui_extension.tortoise_tts
// 0.2.x). Its inputs are positional; the frontend's names are mapped here:
// speaker is the voice and samples is num_autoregressive_samples. The preset,
// cvvp_amount, split_prompt, candidates and generation_name of the old
// /generate_tortoise_<n> are gone: the page applies a preset to its own
// sliders, the engine always splits the prompt, and it makes one take.
// Every event is one chunk of the text; the model settings (model, kv_cache,
// use_deepspeed, half, tokenizer, use_basic_cleaners) travel with each call,
// so there is no separate "apply model settings" call.
func tortoise(c *gradioCall, params any) (any, error) {
	names := []string{"text", "speaker", "seed", "samples", "diffusion_iterations", "temperature",
		"length_penalty", "repetition_penalty", "top_p", "max_mel_tokens", "cond_free", "cond_free_k",
		"diffusion_temperature", "model", "kv_cache", "use_deepspeed", "half", "tokenizer", "use_basic_cleaners"}
	f, err := fields(params, names...)
	if err != nil {
		return nil, err
	}
	tokenizer, err := c.getFile(f["tokenizer"])
	if err != nil {
		return nil, err
	}
	data := make([]any, len(names))
	for i, n := range names {
		data[i] = f[n]
	}
	data[2] = jsToString(f["seed"]) // the engine's seed box is a textbox
	data[17] = tokenizer
	events, err := c.gradioSubmitAll("/generate_tortoise", data)
	if err != nil {
		return nil, err
	}
	results := []any{}
	for _, e := range events {
		if t, _ := prop(e, "type"); t != "data" {
			continue
		}
		proxied, err := proxyGradioFilesInResult(e, c.route.backend, c.route.engine, c.route.files.Mode())
		if err != nil {
			return nil, err
		}
		parts, err := destructure(optProp(proxied, "data"), 3)
		if err != nil {
			return nil, err
		}
		results = append(results, obj("audio", parts[0], "seed", f["seed"], "bundle_name", parts[1], "metadata", parts[2]))
	}
	// Gradio closes a generator with a completed event that repeats the last
	// yielded value: dropping it keeps one entry per chunk.
	if len(results) > 1 {
		results = results[:len(results)-1]
	}
	return results, nil
}

func rvc(c *gradioCall, params any) (any, error) {
	f, err := fields(params, "pitch_up_key", "original_audio", "index", "pitch_collection_method", "model",
		"search_feature_ratio", "filter_radius_pitch", "resample_sample_rate", "voice_envelope_normalizaiton", "protect_breath_sounds")
	if err != nil {
		return nil, err
	}
	blob, err := c.getFile(rvcAudio(f["original_audio"]))
	if err != nil {
		return nil, err
	}
	result, err := c.gradioPredict("/rvc", obj(
		"pitch_up_key", f["pitch_up_key"],
		"original_audio_path", blob,
		"index_path", f["index"],
		"pitch_collection_method", f["pitch_collection_method"],
		"model_path", f["model"],
		"index_rate", f["search_feature_ratio"],
		"filter_radius", f["filter_radius_pitch"],
		"resample_sr", f["resample_sample_rate"],
		"rms_mix_rate", f["voice_envelope_normalizaiton"],
		"protect", f["protect_breath_sounds"],
	))
	if err != nil {
		return nil, err
	}
	parts, err := destructure(resultData(result), 2)
	if err != nil {
		return nil, err
	}
	out := obj("audio", parts[0], "metadata", parts[1])
	rvcAnswerStateNames(out)
	return out, nil
}

func aceStepInfer(c *gradioCall, params any) (any, error) {
	f, err := fields(params, "audio_duration", "tags", "lyrics", "infer_steps", "guidance_scale", "scheduler_type",
		"cfg_type", "granularity_scale", "manual_seeds", "guidance_interval", "guidance_interval_decay",
		"min_guidance_scale", "use_erg_for_tag", "use_erg_for_lyric", "use_erg_for_diffusion", "oss_steps",
		"guidance_scale_text", "guidance_scale_lyric", "audio2audio_enable", "ref_audio_strength", "ref_audio_input", "seed")
	if err != nil {
		return nil, err
	}
	blob, err := c.getFile(aceStepRefAudio(f))
	if err != nil {
		return nil, err
	}
	result, err := c.gradioPredict("/ace_step_infer", obj(
		"audio_duration", f["audio_duration"],
		"prompt", f["tags"],
		"lyrics", f["lyrics"],
		"infer_step", f["infer_steps"],
		"guidance_scale", f["guidance_scale"],
		"scheduler_type", f["scheduler_type"],
		"cfg_type", f["cfg_type"],
		"omega_scale", f["granularity_scale"],
		"manual_seeds", f["manual_seeds"],
		"guidance_interval", f["guidance_interval"],
		"guidance_interval_decay", f["guidance_interval_decay"],
		"min_guidance_scale", f["min_guidance_scale"],
		"use_erg_tag", f["use_erg_for_tag"],
		"use_erg_lyric", f["use_erg_for_lyric"],
		"use_erg_diffusion", f["use_erg_for_diffusion"],
		"oss_steps", f["oss_steps"],
		"guidance_scale_text", f["guidance_scale_text"],
		"guidance_scale_lyric", f["guidance_scale_lyric"],
		"audio2audio_enable", f["audio2audio_enable"],
		"ref_audio_strength", f["ref_audio_strength"],
		"ref_audio_input", blob,
	))
	if err != nil {
		return nil, err
	}
	parts, err := destructure(resultData(result), 2)
	if err != nil {
		return nil, err
	}
	return obj("audio", parts[0], "metadata", parts[1]), nil
}

func getConfigBark(c *gradioCall, _ any) (any, error) {
	result, err := c.gradioPredict("/get_config_bark", []any{})
	if err != nil {
		return nil, err
	}
	data, ok := resultData(result).([]any)
	if !ok {
		return nil, typeError("Cannot read properties of undefined (reading 'map')")
	}
	values := make([]any, len(data))
	for i, x := range data {
		if values[i], err = prop(x, "value"); err != nil {
			return nil, err
		}
	}
	parts, _ := destructure(values, 8)
	return obj(
		"text_use_gpu", parts[0], "text_use_small", parts[1],
		"coarse_use_gpu", parts[2], "coarse_use_small", parts[3],
		"fine_use_gpu", parts[4], "fine_use_small", parts[5],
		"codec_use_gpu", parts[6], "load_models_on_startup", parts[7],
	), nil
}

func objectOf(kv ...any) mapFn {
	return func(result any) (any, error) {
		out := jsjson.NewObject()
		for i := 0; i+1 < len(kv); i += 2 {
			v, err := kv[i+1].(mapFn)(result)
			if err != nil {
				return nil, err
			}
			out.Set(kv[i].(string), v)
		}
		return out, nil
	}
}

func optDataAt(i int) mapFn {
	return func(result any) (any, error) { return optProp(resultData(result), fmt.Sprint(i)), nil }
}

// gradioEndpoints is the endpoints table, in the original's order.
var gradioEndpoints = map[string]endpointFn{
	"maha":                    simpleEndpoint("/maha_tts"),
	"maha_tts_refresh_voices": resolvedPassThrough("/maha_tts_refresh_voices", getChoices),
	"maha_tts_unload_model":   passThrough("/maha_tts_unload_model"),
	"demucs":                  resolvedPassThrough("/demucs", dataOf),
	"demucs_stems":            resolvedPassThrough("/demucs", demucsStemsOf),

	"ultrasinger_generate": ultrasingerGenerate,
	"musicgen":             musicgen,
	"magnet":               simpleEndpoint("/magnet"),

	// The model lists, folders and unload buttons of the built-in MusicGen and MAGNet inputs.
	"magnet_get_models":                resolvedPassThrough("/magnet_get_models", getChoiceValues),
	"magnet_open_model_dir":            passThrough("/magnet_open_model_dir"),
	"magnet_unload_model":              passThrough("/magnet_unload_model"),
	"musicgen_audiogen_get_models":     resolvedPassThrough("/musicgen_audiogen_get_models", getChoiceValues),
	"musicgen_audiogen_open_model_dir": passThrough("/musicgen_audiogen_open_model_dir"),
	"musicgen_audiogen_unload_model":   passThrough("/musicgen_audiogen_unload_model"),

	"vocos_wav":      resolvedPassThrough("/vocos_wav", firstOf),
	"vocos_npz":      vocosNpzFile(resolvedPassThrough("/vocos_npz", firstOf)),
	"encodec_decode": vocosNpzFile(resolvedPassThrough("/encodec_decode", firstOf)),

	"bark_voice_tokenizer_load":      barkVoiceTokenizerLoad,
	"bark_voice_generate":            barkVoiceGenerate,
	"bark":                           bark,
	"reload_old_generation_dropdown": resolvedPassThrough("/reload_old_generation_dropdown", getChoices),
	"bark_favorite":                  barkFavorite,

	"tortoise":                tortoise,
	"tortoise_refresh_models": resolvedPassThrough("/tortoise_refresh_models", getChoices),
	"tortoise_refresh_voices": resolvedPassThrough("/tortoise_refresh_voices", getChoices),

	"open_folder": openFolder,

	"rvc":              rvc,
	"rvc_model_reload": resolvedPassThrough("/rvc_model_reload", getChoices),
	"rvc_index_reload": resolvedPassThrough("/rvc_index_reload", getChoices),
	"rvc_model_open":   passThrough("/rvc_model_open"),
	"rvc_index_open":   passThrough("/rvc_index_open"),
	"rvc_unload_model": passThrough("/rvc_unload_model"),

	"save_config_bark": resolvedPassThrough("/save_config_bark", firstOf),
	"get_config_bark":  getConfigBark,

	"mms":              simpleEndpoint("/mms"),
	"mms_unload_model": passThrough("/mms_unload_model"),

	"vall_e_x_generate":                  simpleEndpoint("/vall_e_x_generate"),
	"vall_e_x_split_text_into_sentences": resolvedPassThrough("/vall_e_x_split_text_into_sentences", objectOf("split_text", optDataAt(0))),
	"vall_e_x_tokenize":                  resolvedPassThrough("/vall_e_x_tokenize", objectOf("tokens", optDataAt(0))),

	"tortoise_unload_model": passThrough("/tortoise_unload_model"),

	"stable_audio_generate": stableAudioGenerate,
	// The page's model controls: what is on disk and loaded, load one, unload it. Each answers the engine's status.
	"stable_audio_status":       noInputFirst("/stable_audio_status"),
	"stable_audio_load_model":   stableAudioLoadModel,
	"stable_audio_unload_model": noInputFirst("/stable_audio_unload_model"),
	"stable_audio_download":     stableAudioDownload,

	"tangoflux_generate": simpleEndpoint("/tangoflux_generate"),

	"kyutai_tts_generate": simpleEndpoint("/kyutai_tts_generate"),

	"orpheus_tts_generate":     simpleEndpoint("/orpheus_tts_generate"),
	"orpheus_tts_unload_model": noInputFirst("/orpheus_tts_unload_model"),

	// MMAudio answers the clip and its facts (size, precision, seed): the history item's audio and metadata.
	"mmaudio_generate":     simpleEndpoint("/mmaudio_generate"),
	"mmaudio_unload_model": noInputFirst("/mmaudio_unload_model"),

	"ace_step_infer": aceStepInfer,

	// ACE Music v1 Flash: the extension's one-call route, answers {audio, metadata}.
	"ace_music_flash_generate": aceMusicFlashGenerate,

	"kokoro_generate": resolvedPassThroughWithParamsLoopback("/kokoro", objectOf(
		"audio", optDataAt(0), "tokens", optDataAt(1), "metadata", optDataAt(2), "folder_root", optDataAt(3))),
	"chatterbox_tts": resolvedPassThroughWithParamsLoopback("/chatterbox_tts", objectOf(
		"audio", optDataAt(0), "metadata", optDataAt(1), "folder_root", optDataAt(2))),

	"chatterbox_unload_model": passThrough("/chatterbox_unload_model"),

	"get_chatterbox_voices": resolvedPassThrough("/get_chatterbox_voices", firstOf),
}

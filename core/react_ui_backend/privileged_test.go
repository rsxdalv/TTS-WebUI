package react_ui_backend

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strconv"
	"strings"
	"testing"
)

var pathParam = regexp.MustCompile(`\{[^}]*\}`)

// callAs sends one request straight to the handler from the given peer address.
func callAs(t *testing.T, h http.Handler, pattern, peer string) *httptest.ResponseRecorder {
	t.Helper()
	method, path, _ := strings.Cut(pattern, " ")
	req := httptest.NewRequest(method, pathParam.ReplaceAllString(path, "x"), strings.NewReader("{}"))
	req.Host = "127.0.0.1:" + strconv.Itoa(testPort)
	req.RemoteAddr = peer
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func claimsHandler(t *testing.T, mode PrivilegedMode) http.Handler {
	t.Helper()
	core := &Core{}
	core.Set(newFakeCore(t).srv.URL, fakeToken)
	h, err := NewHandler(Config{Root: exportFixture(t), Port: testPort, Routes: routes(t, strings.Join(claimNames(), ",")),
		Core: core, Privileged: mode, ControlPort: 7999})
	if err != nil {
		t.Fatal(err)
	}
	return h
}

const (
	localText   = "only available on this computer"
	blockedText = "this is the normal port"
	lan         = "192.168.1.5:50000"
	here        = "127.0.0.1:50000"
)

func refusedWith(rec *httptest.ResponseRecorder, text string) bool {
	return rec.Code == http.StatusForbidden && strings.Contains(rec.Body.String(), text)
}

func anyGuard(rec *httptest.ResponseRecorder) bool {
	return strings.Contains(rec.Body.String(), localText) || strings.Contains(rec.Body.String(), blockedText)
}

// What each tier does on each kind of server, for every route that names a tier.
func TestPrivilegedTiersByMode(t *testing.T) {
	for _, mode := range []PrivilegedMode{PrivilegedLocal, PrivilegedOpen, PrivilegedBlocked} {
		h := claimsHandler(t, mode)
		var priv, local int
		for _, c := range registeredClaims() {
			for _, p := range c.Privileged {
				priv++
				fromLAN, fromHere := callAs(t, h, p, lan), callAs(t, h, p, here)
				switch mode {
				case PrivilegedOpen:
					if anyGuard(fromLAN) || anyGuard(fromHere) {
						t.Errorf("%s on the control port was refused", p)
					}
				case PrivilegedBlocked:
					if !refusedWith(fromHere, blockedText) || !refusedWith(fromLAN, blockedText) {
						t.Errorf("%s on the normal port: %d / %d", p, fromHere.Code, fromLAN.Code)
					}
					var body struct {
						Blocked     bool `json:"blocked"`
						ControlPort int  `json:"control_port"`
					}
					_ = json.Unmarshal(fromHere.Body.Bytes(), &body)
					if !body.Blocked || body.ControlPort != 7999 {
						t.Errorf("%s: the refusal does not say where the control port is: %s", p, fromHere.Body.String())
					}
				default:
					if !refusedWith(fromLAN, localText) || anyGuard(fromHere) {
						t.Errorf("%s with no control port: LAN %d, here %d", p, fromLAN.Code, fromHere.Code)
					}
				}
			}
			for _, p := range c.LocalOnly {
				local++
				fromLAN, fromHere := callAs(t, h, p, lan), callAs(t, h, p, here)
				if anyGuard(fromHere) {
					t.Errorf("%s from this computer was refused (%v)", p, mode)
				}
				if mode == PrivilegedOpen {
					if anyGuard(fromLAN) {
						t.Errorf("%s on the control port was refused", p)
					}
				} else if !refusedWith(fromLAN, localText) {
					t.Errorf("%s from a LAN peer (%v): %d", p, mode, fromLAN.Code)
				}
			}
		}
		if priv < 4 || local < 12 {
			t.Fatalf("%v: %d privileged and %d local-only routes; was a list lost?", mode, priv, local)
		}
	}
}

func TestLoopbackPeerSpellings(t *testing.T) {
	for peer, want := range map[string]bool{
		"127.0.0.1:1": true, "[::1]:1": true, "[::ffff:127.0.0.1]:1": true,
		"192.168.1.5:1": false, "[fe80::1]:1": false, "10.0.0.2:1": false, "garbage": false, "": false,
	} {
		if got := loopbackPeer(peer); got != want {
			t.Errorf("loopbackPeer(%q) = %v, want %v", peer, got, want)
		}
	}
}

// TTS_GO_PRIVILEGED_REMOTE=1 lifts the peer condition (Docker with a published
// port); the Host name rule stays.
func TestPrivilegedRemoteOptOut(t *testing.T) {
	t.Setenv(privilegedRemoteEnv, "1")
	h := claimsHandler(t, PrivilegedLocal)
	if rec := callAs(t, h, "POST /api/go-data/extensions/{op}", lan); anyGuard(rec) {
		t.Fatalf("opt-out ignored: %d %s", rec.Code, rec.Body.String())
	}
	req := httptest.NewRequest("POST", "/api/go-data/extensions/install", strings.NewReader("{}"))
	req.Host = "192.168.1.9:" + strconv.Itoa(testPort)
	req.RemoteAddr = lan
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code < 400 {
		t.Fatalf("a non-loopback Host got through with the opt-out: %d", rec.Code)
	}
}

func TestClaimTiersAreChecked(t *testing.T) {
	for name, c := range map[string]Claim{
		"not served": {Switch: "test-bad1", Patterns: []string{"GET /a"}, LocalOnly: []string{"GET /b"}},
		"both tiers": {Switch: "test-bad2", Patterns: []string{"GET /a"}, Privileged: []string{"GET /a"}, LocalOnly: []string{"GET /a"}},
	} {
		c.Handler = func(Deps) http.Handler { return http.NotFoundHandler() }
		func() {
			defer func() {
				if recover() == nil {
					t.Errorf("%s: RegisterClaim accepted it", name)
				}
			}()
			RegisterClaim(c)
		}()
	}
}

// The page asks which kind of port it is on.
func TestPrivilegesInfo(t *testing.T) {
	for mode, want := range map[PrivilegedMode]struct {
		name    string
		allowed bool
	}{PrivilegedOpen: {"open", true}, PrivilegedBlocked: {"blocked", false}, PrivilegedLocal: {"local", true}} {
		rec := callAs(t, claimsHandler(t, mode), "GET /api/go-data/privileges", here)
		var got privilegesInfo
		if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil || rec.Code != 200 {
			t.Fatalf("%v: %d %s", mode, rec.Code, rec.Body.String())
		}
		if got.Mode != want.name || got.Allowed != want.allowed || got.ControlPort != 7999 {
			t.Errorf("%v: %+v", mode, got)
		}
	}
	if got := callAs(t, claimsHandler(t, PrivilegedLocal), "GET /api/go-data/privileges", lan); strings.Contains(got.Body.String(), `"allowed":true`) {
		t.Errorf("a LAN peer is told it may do privileged actions: %s", got.Body.String())
	}
}

// Installing an onnx model can put the engine (a program) on the machine, so it
// is a control-port action; removing a model is local-only. Speech stays open.
func TestOnnxInstallIsPrivileged(t *testing.T) {
	inTier := func(tier func(Claim) []string, route string) bool {
		for _, c := range registeredClaims() {
			for _, p := range tier(c) {
				if p == route {
					return true
				}
			}
		}
		return false
	}
	priv := func(c Claim) []string { return c.Privileged }
	local := func(c Claim) []string { return c.LocalOnly }
	if !inTier(priv, "POST /api/go-data/onnx/install") {
		t.Error("onnx install must be a privileged route")
	}
	if !inTier(local, "POST /api/go-data/onnx/uninstall") || inTier(priv, "POST /api/go-data/onnx/speech") || inTier(local, "POST /api/go-data/onnx/speech") {
		t.Error("onnx uninstall is local-only; speech is not restricted")
	}
	h := claimsHandler(t, PrivilegedBlocked)
	if rec := callAs(t, h, "POST /api/go-data/onnx/install", lan); !refusedWith(rec, blockedText) {
		t.Errorf("a LAN peer must not be able to start an install on the normal port: %d", rec.Code)
	}
}

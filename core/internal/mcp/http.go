package mcp

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"net"
	"net/http"
	"strings"
	"time"

	sdk "github.com/modelcontextprotocol/go-sdk/mcp"
)

// MinTokenLen is the shortest bearer token HTTP mode accepts.
const MinTokenLen = 16

const (
	// maxHTTPBody is the largest request: a transcribe_audio call carries up to 25 MB of audio as
	// base64 (about 33 MB). It is read only after the bearer token is checked.
	maxHTTPBody = 40 << 20
	// sessionIdle closes a session its client has not touched for this long.
	sessionIdle = 30 * time.Minute
	// maxInFlight bounds the requests answered at once (a run holds its request open).
	maxInFlight = 16
)

// CheckListen refuses an HTTP address that is not loopback, or a missing or
// short token. No token means no listener.
func CheckListen(addr, token string) error {
	if err := CheckLoopback(addr); err != nil {
		return err
	}
	if len(token) < MinTokenLen {
		return fmt.Errorf("HTTP mode needs a token of at least %d characters (see --token-env)", MinTokenLen)
	}
	return nil
}

// CheckLoopback refuses an address that is not a loopback IP (or localhost) with a port.
func CheckLoopback(addr string) error {
	host, _, err := net.SplitHostPort(addr)
	if err != nil {
		return fmt.Errorf("--http %q: %w", addr, err)
	}
	if host != "localhost" {
		ip := net.ParseIP(host)
		if ip == nil || !ip.IsLoopback() {
			return errors.New("--http must be a loopback address such as 127.0.0.1:7779")
		}
	}
	return nil
}

// NewToken makes a bearer token (256 random bits) and the hash to store in its place. The token is
// shown to its owner once; only the hash is kept, so a copy of the settings file is not a key.
func NewToken() (token, hash string, err error) {
	b := make([]byte, 32)
	if _, err = rand.Read(b); err != nil {
		return "", "", err
	}
	token = "ttsmcp_" + base64.RawURLEncoding.EncodeToString(b)
	return token, HashToken(token), nil
}

// HashToken is the hex SHA-256 of a token.
func HashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

// TokenMatches reports whether token has the stored hash, in constant time. A malformed or empty
// hash matches nothing.
func TokenMatches(hash, token string) bool {
	want, err := hex.DecodeString(strings.TrimSpace(hash))
	if err != nil || len(want) != sha256.Size {
		return false
	}
	got := sha256.Sum256([]byte(token))
	return subtle.ConstantTimeCompare(got[:], want) == 1
}

// Handler serves one MCP server over Streamable HTTP. A request needs the
// bearer token; the SDK rejects a non-loopback Host (DNS rebinding) and the
// standard library rejects a cross-origin browser request.
func Handler(s *sdk.Server, token string) http.Handler {
	want := []byte(token)
	return HandlerFor(func(*http.Request) *sdk.Server { return s }, func(got string) bool {
		return subtle.ConstantTimeCompare([]byte(got), want) == 1
	})
}

// HandlerFor serves the server that newServer returns for each new session. allowed is asked for
// the bearer token of every request and may change its answer over time (a token can be replaced
// or revoked while the listener runs). newServer may return nil to refuse a session.
func HandlerFor(newServer func(*http.Request) *sdk.Server, allowed func(token string) bool) http.Handler {
	inner := sdk.NewStreamableHTTPHandler(newServer, &sdk.StreamableHTTPOptions{
		MaxRequestBodyBytes: maxHTTPBody,
		SessionTimeout:      sessionIdle,
	})
	guarded := http.NewCrossOriginProtection().Handler(inner)
	slots := make(chan struct{}, maxInFlight)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		if !ok || token == "" || !allowed(token) {
			w.Header().Set("WWW-Authenticate", "Bearer")
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		select {
		case slots <- struct{}{}:
			defer func() { <-slots }()
		default:
			http.Error(w, "too many requests in progress", http.StatusServiceUnavailable)
			return
		}
		guarded.ServeHTTP(w, r)
	})
}

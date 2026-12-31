// Package share lets the person running the app open it to people they send a
// qURL link to (https://layerv.ai). The qURL command-line tool delivers their
// requests to a listener of its own, the gate, never to the app's public port:
// everything it delivers comes from 127.0.0.1, which the app would otherwise
// trust as this computer. The gate marks each request as a visitor's
// (IsVisitor) before handing it to the router.
package share

import (
	"crypto/tls"
	"net"
	"net/http"
	"net/url"
	"strings"
)

// publicSuffix ends the host names qURL serves a shared app on.
const publicSuffix = ".qurl.site"

// visitorAddr stands in for the visitor's address. It is from the documentation
// range (RFC 5737), so no "is this a loopback client" test can pass on it.
const visitorAddr = "192.0.2.1:9"

// Gate serves what the qURL connector forwards to listenAddr ("127.0.0.1:port").
func Gate(upstream http.Handler, listenAddr string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// DNS rebinding guard: another site's name resolving to 127.0.0.1 must
		// not reach the app. The listen address is accepted for a connector
		// that rewrites Host to its target.
		if !qurlHost(r.Host) && r.Host != listenAddr {
			http.Error(w, "bad request: invalid Host", http.StatusBadRequest)
			return
		}
		if !allowedOrigin(r) {
			http.Error(w, "forbidden: cross-origin request", http.StatusForbidden)
			return
		}
		v := r.Clone(MarkVisitor(r.Context()))
		v.RemoteAddr = visitorAddr
		// The visitor's link is https; the router reads this to say so to the
		// extension pages, which build their own URLs.
		v.TLS = &tls.ConnectionState{}
		upstream.ServeHTTP(w, v)
	})
}

func qurlHost(hostport string) bool {
	host, _, err := net.SplitHostPort(hostport)
	if err != nil {
		host = hostport
	}
	return strings.HasSuffix(strings.ToLower(host), publicSuffix)
}

// allowedOrigin refuses cross-site requests. The Host qURL forwards need not be
// the one in the visitor's address bar, so same-origin is judged by
// Sec-Fetch-Site, which a page's scripts cannot set.
func allowedOrigin(r *http.Request) bool {
	origins, present := r.Header["Origin"]
	if !present {
		return true
	}
	if len(origins) != 1 {
		return false
	}
	u, err := url.Parse(origins[0])
	if err != nil || u.Host == "" {
		return false
	}
	if strings.EqualFold(u.Host, r.Host) {
		return true
	}
	if site := r.Header.Get("Sec-Fetch-Site"); site != "" {
		return site == "same-origin"
	}
	// Some browsers send no Sec-Fetch-Site with a WebSocket upgrade. Allow the
	// session origins qURL serves links on.
	return strings.EqualFold(r.Header.Get("Upgrade"), "websocket") &&
		u.Scheme == "https" && qurlHost(u.Host) && strings.HasPrefix(u.Host, "q-")
}

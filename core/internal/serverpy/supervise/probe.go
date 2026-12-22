package supervise

import (
	"context"
	"crypto/tls"
	"fmt"
	"net"
	"net/http"
	"strconv"
	"time"
)

// probeFunc reports whether something answers on 127.0.0.1:port.
type probeFunc func(ctx context.Context, port int) bool

// tcpProbe succeeds when a TCP connection to 127.0.0.1:port is accepted.
func tcpProbe(ctx context.Context, port int) bool {
	d := net.Dialer{Timeout: 400 * time.Millisecond}
	conn, err := d.DialContext(ctx, "tcp", net.JoinHostPort("127.0.0.1", strconv.Itoa(port)))
	if err != nil {
		return false
	}
	_ = conn.Close()
	return true
}

// probeClient never follows redirects: a 3xx is an answer.
var probeClient = &http.Client{
	Timeout: 1500 * time.Millisecond,
	CheckRedirect: func(*http.Request, []*http.Request) error {
		return http.ErrUseLastResponse
	},
}

// tlsProbeClient skips certificate verification: it only asks our own router,
// on 127.0.0.1, whether it answers, and the certificate is usually issued for a
// host name the probe does not use.
var tlsProbeClient = &http.Client{
	Timeout:       probeClient.Timeout,
	CheckRedirect: probeClient.CheckRedirect,
	Transport:     &http.Transport{TLSClientConfig: &tls.Config{InsecureSkipVerify: true}, DisableKeepAlives: true},
}

// publicURLScheme is the URL of the public port, https when the router serves TLS.
func publicURLScheme(port int, useTLS bool) string {
	if useTLS {
		return fmt.Sprintf("https://127.0.0.1:%d", port)
	}
	return fmt.Sprintf("http://127.0.0.1:%d", port)
}

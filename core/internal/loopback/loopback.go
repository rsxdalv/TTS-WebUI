// Package loopback says whether an address a request names is this computer.
package loopback

import (
	"net"
	"strings"
)

// Host reports whether a Host header (with or without a port) names this computer.
func Host(hostport string) bool {
	host, _, err := net.SplitHostPort(hostport)
	if err != nil {
		host = hostport
	}
	host = strings.Trim(host, "[]")
	return host == "127.0.0.1" || host == "localhost" || host == "::1"
}

// Package testlisten keeps the listeners of tests on this machine. Windows
// Firewall asks the user about every program that listens on the network, and
// go test builds a new program on every run, so no answer to it is remembered.
package testlisten

import "net"

// Loopback is net.Listen for tests. An address that other machines could reach
// is bound on loopback instead, and the listener still reports the address that
// was asked for, so a test can check what the code wanted to bind.
func Loopback(network, address string) (net.Listener, error) {
	host, port, err := net.SplitHostPort(address)
	if err != nil {
		return nil, err
	}
	ip := net.ParseIP(host)
	if host == "localhost" || ip.IsLoopback() {
		return net.Listen(network, address)
	}
	local, unspecified := "127.0.0.1", net.IPv4zero
	if network == "tcp6" {
		local, unspecified = "::1", net.IPv6unspecified
	}
	if ip == nil {
		ip = unspecified
	}
	l, err := net.Listen(network, net.JoinHostPort(local, port))
	if err != nil {
		return nil, err
	}
	a := *l.Addr().(*net.TCPAddr)
	a.IP = ip
	return asked{l, &a}, nil
}

type asked struct {
	net.Listener
	addr net.Addr
}

func (a asked) Addr() net.Addr { return a.addr }
